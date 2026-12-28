package com.marketforge.service;

import com.marketforge.config.SoftLaunchProperties;
import com.marketforge.entity.User;
import com.marketforge.exception.PaymentsPausedException;
import com.marketforge.exception.TransactionLimitExceededException;
import com.marketforge.money.MoneyMath;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.sql.Timestamp;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;

/**
 * Runtime soft-launch guardrails shared across all application replicas via PostgreSQL:
 * - Admin payment/payout kill switch
 * - Per-order and per-buyer 24h transaction caps
 * - Invite-only email allowlist / invite code gate on new sign-ups
 */
@Slf4j
@Service
@RequiredArgsConstructor
public class PlatformControlService {

    public static final String PAYMENTS_PAUSED_KEY = "PAYMENTS_PAUSED";

    private final JdbcTemplate jdbcTemplate;
    private final SoftLaunchProperties softLaunchProperties;

    public boolean isPaymentsPaused() {
        if (softLaunchProperties.isPaymentsPaused()) {
            return true;
        }
        List<Boolean> rows = jdbcTemplate.query(
                "SELECT enabled FROM platform_controls WHERE control_key = ?",
                (rs, rowNum) -> rs.getBoolean(1),
                PAYMENTS_PAUSED_KEY);
        return !rows.isEmpty() && Boolean.TRUE.equals(rows.get(0));
    }

    public void requirePaymentsNotPaused() {
        if (isPaymentsPaused()) {
            throw new PaymentsPausedException(
                    "New payments and payouts are temporarily paused by platform administrators. Existing in-flight settlements remain unaffected.");
        }
    }

    @Transactional
    public Map<String, Object> setPaymentsPaused(User admin, boolean paused, String reason) {
        String safeReason = (reason != null && !reason.isBlank()) ? reason.trim() : (paused ? "Paused by admin" : "Resumed by admin");
        jdbcTemplate.update("""
                INSERT INTO platform_controls (control_key, enabled, reason, updated_by, updated_at)
                VALUES (?, ?, ?, ?, NOW())
                ON CONFLICT (control_key) DO UPDATE SET
                    enabled = EXCLUDED.enabled,
                    reason = EXCLUDED.reason,
                    updated_by = EXCLUDED.updated_by,
                    updated_at = NOW()
                """, PAYMENTS_PAUSED_KEY, paused, safeReason, admin != null ? admin.getId() : null);
        log.warn("ADMIN CONTROL: PAYMENTS_PAUSED set to {} by adminId={} reason={}",
                paused, admin != null ? admin.getId() : "system", safeReason);
        return getControlsSnapshot();
    }

    public Map<String, Object> getControlsSnapshot() {
        Map<String, Object> snap = new LinkedHashMap<>();
        snap.put("paymentsPaused", isPaymentsPaused());
        snap.put("paymentsPausedByEnv", softLaunchProperties.isPaymentsPaused());
        snap.put("maxOrderAmountCents", softLaunchProperties.getMaxOrderAmountCents());
        snap.put("maxUserDailyVolumeCents", softLaunchProperties.getMaxUserDailyVolumeCents());
        snap.put("inviteOnlyEnabled", softLaunchProperties.isInviteOnlyEnabled());
        snap.put("allowedEmailsCount", softLaunchProperties.parsedAllowedEmails().size());
        return snap;
    }

    public void enforceBuyerDailyCap(Long buyerId, long newAmountCents) {
        long cap = softLaunchProperties.getMaxUserDailyVolumeCents();
        if (cap <= 0L) {
            return;
        }
        Timestamp since = Timestamp.from(Instant.now().minus(24, ChronoUnit.HOURS));
        Long usedObj = jdbcTemplate.queryForObject("""
                SELECT COALESCE(SUM(amount_total), 0)
                FROM orders
                WHERE buyer_id = ?
                  AND created_at >= ?
                  AND status NOT IN ('CANCELLED', 'FAILED', 'REFUNDED')
                """, Long.class, buyerId, since);
        long used = usedObj != null ? usedObj : 0L;
        long projected = Math.addExact(used, newAmountCents);
        if (projected > cap) {
            throw new TransactionLimitExceededException(
                    "DAILY_VOLUME_CAP_EXCEEDED",
                    "This order exceeds your 24-hour soft-launch limit of $"
                            + MoneyMath.formatMinorUnitsAsUsdString(cap),
                    cap,
                    projected
            );
        }
    }

    public void enforceInviteAccess(String email, String providedInviteCode) {
        if (!softLaunchProperties.isInviteOnlyEnabled()) {
            return;
        }
        String normalizedEmail = email != null ? email.trim().toLowerCase() : "";
        Set<String> allowlist = softLaunchProperties.parsedAllowedEmails();
        if (!allowlist.isEmpty() && allowlist.contains(normalizedEmail)) {
            return;
        }
        String expectedCode = softLaunchProperties.getInviteCode();
        if (expectedCode != null && !expectedCode.isBlank()
                && providedInviteCode != null && !providedInviteCode.isBlank()
                && MessageDigest.isEqual(
                        expectedCode.trim().getBytes(StandardCharsets.UTF_8),
                        providedInviteCode.trim().getBytes(StandardCharsets.UTF_8))) {
            return;
        }
        throw new AccessDeniedException(
                "MarketForge is currently in invite-only beta. A valid invite code or allowlisted email is required.");
    }
}
