package com.marketforge.integration;

import com.fasterxml.jackson.databind.JsonNode;
import com.marketforge.config.SoftLaunchProperties;
import com.marketforge.entity.Listing;
import com.marketforge.entity.User;
import com.marketforge.service.PlatformControlService;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.access.AccessDeniedException;

import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

/**
 * Verifies Phase 5 soft-launch controls:
 * - Admin payment/payout kill switch persisted in Postgres (503 PAYMENTS_PAUSED)
 * - Per-order maximum cap (422 MAX_ORDER_AMOUNT_EXCEEDED)
 * - Per-buyer 24-hour volume cap (422 DAILY_VOLUME_CAP_EXCEEDED)
 * - Invite-only email allowlist / invite code gate
 */
class SoftLaunchControlsIntegrationTest extends CharacterizationHttpTestSupport {

    @Autowired private JdbcTemplate jdbcTemplate;

    @Test
    @DisplayName("Payment kill switch blocks new intents and payouts with 503 and requires admin role")
    void paymentKillSwitchBlocksAndResumesSafely() {
        User buyer = createBuyer("sl-ks-b");
        User seller = createSeller("sl-ks-s");
        User admin = createAdmin("sl-ks-a");
        Listing listing = createActiveListing(seller, 10_000L, 3);

        // Non-admin cannot toggle kill switch
        assertThat(postJson("/api/v1/admin/controls/payments-pause", buyer,
                Map.of("paused", true, "reason", "unauthorized")).getStatusCode())
                .isEqualTo(HttpStatus.FORBIDDEN);

        try {
            // Admin pauses payments
            ResponseEntity<JsonNode> pauseResp = postJson("/api/v1/admin/controls/payments-pause", admin,
                    Map.of("paused", true, "reason", "Smoke test pause"));
            assertThat(pauseResp.getStatusCode()).isEqualTo(HttpStatus.OK);
            assertThat(pauseResp.getBody().get("data").get("paymentsPaused").asBoolean()).isTrue();

            ResponseEntity<JsonNode> snap = getJson("/api/v1/admin/controls", admin);
            assertThat(snap.getStatusCode()).isEqualTo(HttpStatus.OK);
            assertThat(snap.getBody().get("data").get("paymentsPaused").asBoolean()).isTrue();

            // New payment intent blocked with 503 PAYMENTS_PAUSED
            ResponseEntity<JsonNode> intentResp = postJson("/api/v1/payments/create-intent", buyer,
                    Map.of("listingId", listing.getId(), "amount", 10_000L, "currency", "USD"));
            assertThat(intentResp.getStatusCode()).isEqualTo(HttpStatus.SERVICE_UNAVAILABLE);
            assertThat(intentResp.getBody().get("data").get("error").asText()).isEqualTo("PAYMENTS_PAUSED");

            // Seller payout blocked with 503 PAYMENTS_PAUSED
            ResponseEntity<JsonNode> payoutResp = postJson("/api/v1/wallet/payout", seller,
                    Map.of("amount", 1_000L, "payoutMethod", "STRIPE_CONNECT"));
            assertThat(payoutResp.getStatusCode()).isEqualTo(HttpStatus.SERVICE_UNAVAILABLE);
            assertThat(payoutResp.getBody().get("data").get("error").asText()).isEqualTo("PAYMENTS_PAUSED");

            // Admin resumes payments
            ResponseEntity<JsonNode> resumeResp = postJson("/api/v1/admin/controls/payments-pause", admin,
                    Map.of("paused", false, "reason", "Smoke test resolved"));
            assertThat(resumeResp.getStatusCode()).isEqualTo(HttpStatus.OK);
            assertThat(resumeResp.getBody().get("data").get("paymentsPaused").asBoolean()).isFalse();

            // Payment intent creation works again
            ResponseEntity<JsonNode> resumedIntent = postJson("/api/v1/payments/create-intent", buyer,
                    Map.of("listingId", listing.getId(), "amount", 10_000L, "currency", "USD"));
            assertThat(resumedIntent.getStatusCode()).isEqualTo(HttpStatus.OK);
        } finally {
            postJson("/api/v1/admin/controls/payments-pause", admin,
                    Map.of("paused", false, "reason", "test cleanup"));
        }
    }

    @Test
    @DisplayName("Per-order max cap rejects orders above $1,000.00 default with 422 MAX_ORDER_AMOUNT_EXCEEDED")
    void perOrderMaxCapEnforced() {
        User buyer = createBuyer("sl-max-b");
        User seller = createSeller("sl-max-s");
        Listing overCap = createActiveListing(seller, 100_001L, 5);

        ResponseEntity<JsonNode> resp = postJson("/api/v1/orders", buyer,
                Map.of("listingId", overCap.getId()));
        assertThat(resp.getStatusCode()).isEqualTo(HttpStatus.UNPROCESSABLE_ENTITY);
        JsonNode data = resp.getBody().get("data");
        assertThat(data.get("error").asText()).isEqualTo("MAX_ORDER_AMOUNT_EXCEEDED");
        assertThat(data.get("limitCents").asLong()).isEqualTo(100_000L);
        assertThat(data.get("actualCents").asLong()).isEqualTo(100_001L);
    }

    @Test
    @DisplayName("Per-buyer 24h cap rejects new payment intents exceeding $2,000.00 default with 422 DAILY_VOLUME_CAP_EXCEEDED")
    void buyerDailyVolumeCapEnforced() {
        User buyer = createBuyer("sl-day-b");
        User seller = createSeller("sl-day-s");
        Listing first = createActiveListing(seller, 100_000L, 5);
        Listing second = createActiveListing(seller, 50_000L, 5);
        Listing third = createActiveListing(seller, 60_000L, 5);

        createFundedOrder(buyer, first);
        createFundedOrder(buyer, second);

        ResponseEntity<JsonNode> overDaily = postJson("/api/v1/payments/create-intent", buyer,
                Map.of("listingId", third.getId(), "amount", 60_000L, "currency", "USD"));
        assertThat(overDaily.getStatusCode()).isEqualTo(HttpStatus.UNPROCESSABLE_ENTITY);
        JsonNode data = overDaily.getBody().get("data");
        assertThat(data.get("error").asText()).isEqualTo("DAILY_VOLUME_CAP_EXCEEDED");
        assertThat(data.get("limitCents").asLong()).isEqualTo(200_000L);
        assertThat(data.get("actualCents").asLong()).isEqualTo(210_000L);
    }

    @Test
    @DisplayName("Invite-only gate blocks non-allowlisted users without valid code and allows VIP email or matching code")
    void inviteOnlyGateEnforced() {
        SoftLaunchProperties props = new SoftLaunchProperties();
        props.setInviteOnlyEnabled(true);
        props.setAllowedEmails("vip@example.com, founder@marketforge.dev");
        props.setInviteCode("BETA-2026");
        PlatformControlService control = new PlatformControlService(jdbcTemplate, props);

        assertThatThrownBy(() -> control.enforceInviteAccess("stranger@example.com", null))
                .isInstanceOf(AccessDeniedException.class);
        assertThatThrownBy(() -> control.enforceInviteAccess("stranger@example.com", "WRONG"))
                .isInstanceOf(AccessDeniedException.class);

        // Allowlisted email (case-insensitive) passes without code
        control.enforceInviteAccess("VIP@Example.COM", null);
        // Non-allowlisted email passes with matching invite code
        control.enforceInviteAccess("stranger@example.com", "BETA-2026");
    }
}
