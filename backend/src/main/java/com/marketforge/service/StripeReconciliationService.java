package com.marketforge.service;

import com.marketforge.entity.ReconciliationReport;
import com.marketforge.repository.ReconciliationReportRepository;
import com.stripe.model.BalanceTransaction;
import com.stripe.model.BalanceTransactionCollection;
import com.stripe.net.RequestOptions;
import com.stripe.param.BalanceTransactionListParams;
import io.micrometer.core.instrument.MeterRegistry;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.List;

/**
 * Daily Stripe balance-transaction reconciliation comparing Stripe charges, refunds,
 * and Connect transfers against the internal double-entry ledger.
 */
@Slf4j
@Service
@RequiredArgsConstructor
public class StripeReconciliationService {

    private final ReconciliationReportRepository reconciliationReportRepository;
    private final JdbcTemplate jdbcTemplate;

    @Autowired(required = false)
    private MeterRegistry meterRegistry;

    @Value("${stripe.api-key:sk_test_placeholder}")
    private String stripeApiKey;

    @Scheduled(cron = "${marketforge.stripe.reconciliation-cron:0 0 2 * * *}")
    public void runDailyReconciliation() {
        if (!hasConfiguredStripeKey()) {
            return;
        }
        ReconciliationReport report = reconcileDate(LocalDate.now());
        if ("MISMATCH".equals(report.getStatus())) {
            log.error("ALERT: Daily Stripe reconciliation mismatch for date={} varianceMinor={}: {}",
                    report.getReportDate(), report.getVarianceMinor(), report.getDetails());
        } else {
            log.info("Daily Stripe reconciliation completed for date={} status={}",
                    report.getReportDate(), report.getStatus());
        }
    }

    @Transactional
    public ReconciliationReport reconcileDate(LocalDate reportDate) {
        LocalDateTime cutoff = reportDate.plusDays(1).atStartOfDay();

        long ledgerCaptured = queryLedgerSum("""
                SELECT COALESCE(SUM(e.amount), 0)
                FROM financial_ledger_entries e
                JOIN financial_ledger_transactions t ON t.id = e.transaction_id
                JOIN financial_ledger_accounts a ON a.id = e.account_id
                WHERE t.event_type = 'ESCROW_CAPTURE'
                  AND a.code = '1010_ESCROW_HOLDING'
                  AND e.entry_type = 'DEBIT'
                  AND e.created_at < ?
                """, cutoff);

        long ledgerRefunded = queryLedgerSum("""
                SELECT COALESCE(SUM(e.amount), 0)
                FROM financial_ledger_entries e
                JOIN financial_ledger_transactions t ON t.id = e.transaction_id
                JOIN financial_ledger_accounts a ON a.id = e.account_id
                WHERE t.event_type IN ('ORDER_REFUND', 'PARTIAL_SETTLEMENT')
                  AND a.code = '1010_ESCROW_HOLDING'
                  AND e.entry_type = 'CREDIT'
                  AND e.created_at < ?
                """, cutoff);

        long ledgerPayout = queryLedgerSum("""
                SELECT COALESCE(SUM(e.amount), 0)
                FROM financial_ledger_entries e
                JOIN financial_ledger_transactions t ON t.id = e.transaction_id
                JOIN financial_ledger_accounts a ON a.id = e.account_id
                WHERE t.event_type = 'PAYOUT_SETTLEMENT'
                  AND a.code = '1020_BANK_SETTLEMENT'
                  AND e.entry_type = 'CREDIT'
                  AND e.created_at < ?
                """, cutoff);

        long ledgerNet = ledgerCaptured - ledgerRefunded - ledgerPayout;

        long stripeCaptured = 0L;
        long stripeRefunded = 0L;
        long stripePayout = 0L;
        String status;
        String details;

        try {
            RequestOptions opts = RequestOptions.builder().setApiKey(stripeApiKey).build();
            BalanceTransactionListParams.Builder params = BalanceTransactionListParams.builder().setLimit(100L);
            String startingAfter = null;

            while (true) {
                if (startingAfter != null) {
                    params.setStartingAfter(startingAfter);
                }
                BalanceTransactionCollection page = BalanceTransaction.list(params.build(), opts);
                List<BalanceTransaction> items = page.getData();
                if (items == null || items.isEmpty()) {
                    break;
                }
                for (BalanceTransaction bt : items) {
                    String type = bt.getType() != null ? bt.getType() : "";
                    long amt = bt.getAmount() != null ? bt.getAmount() : 0L;
                    switch (type) {
                        case "charge", "payment" -> stripeCaptured = Math.addExact(stripeCaptured, amt);
                        case "refund", "payment_refund" -> stripeRefunded = Math.addExact(stripeRefunded, Math.abs(amt));
                        case "transfer", "payout" -> stripePayout = Math.addExact(stripePayout, Math.abs(amt));
                        default -> { }
                    }
                }
                if (!Boolean.TRUE.equals(page.getHasMore())) {
                    break;
                }
                startingAfter = items.get(items.size() - 1).getId();
            }

            long stripeNet = stripeCaptured - stripeRefunded - stripePayout;
            long variance = stripeNet - ledgerNet;
            boolean exactMatch = variance == 0L
                    && stripeCaptured == ledgerCaptured
                    && stripeRefunded == ledgerRefunded
                    && stripePayout == ledgerPayout;

            status = exactMatch ? "MATCHED" : "MISMATCH";
            details = String.format(
                    "stripe={captured:%d,refunded:%d,payout:%d,net:%d}, ledger={captured:%d,refunded:%d,payout:%d,net:%d}",
                    stripeCaptured, stripeRefunded, stripePayout, stripeNet,
                    ledgerCaptured, ledgerRefunded, ledgerPayout, ledgerNet);

            if (!exactMatch && meterRegistry != null) {
                meterRegistry.counter("marketforge.stripe.reconciliation.mismatches").increment();
            }

            return upsertReport(reportDate, status, stripeCaptured, ledgerCaptured,
                    stripeRefunded, ledgerRefunded, stripePayout, ledgerPayout,
                    stripeNet, ledgerNet, variance, details);
        } catch (Exception ex) {
            log.error("Stripe reconciliation failed for date={}: {}", reportDate, ex.getMessage(), ex);
            if (meterRegistry != null) {
                meterRegistry.counter("marketforge.stripe.reconciliation.mismatches").increment();
            }
            return upsertReport(reportDate, "ERROR", stripeCaptured, ledgerCaptured,
                    stripeRefunded, ledgerRefunded, stripePayout, ledgerPayout,
                    0L, ledgerNet, -ledgerNet, "Error: " + ex.getMessage());
        }
    }

    private ReconciliationReport upsertReport(
            LocalDate reportDate,
            String status,
            long stripeCaptured,
            long ledgerCaptured,
            long stripeRefunded,
            long ledgerRefunded,
            long stripePayout,
            long ledgerPayout,
            long stripeNet,
            long ledgerNet,
            long variance,
            String details) {

        ReconciliationReport report = reconciliationReportRepository.findByReportDate(reportDate)
                .orElseGet(ReconciliationReport::new);
        report.setReportDate(reportDate);
        report.setStatus(status);
        report.setStripeCapturedMinor(stripeCaptured);
        report.setLedgerCapturedMinor(ledgerCaptured);
        report.setStripeRefundedMinor(stripeRefunded);
        report.setLedgerRefundedMinor(ledgerRefunded);
        report.setStripePayoutMinor(stripePayout);
        report.setLedgerPayoutMinor(ledgerPayout);
        report.setStripeNetMinor(stripeNet);
        report.setLedgerNetMinor(ledgerNet);
        report.setVarianceMinor(variance);
        report.setDetails(details);
        return reconciliationReportRepository.save(report);
    }

    private long queryLedgerSum(String sql, LocalDateTime cutoff) {
        Long value = jdbcTemplate.queryForObject(sql, Long.class, cutoff);
        return value != null ? value : 0L;
    }

    private boolean hasConfiguredStripeKey() {
        return stripeApiKey != null && !stripeApiKey.isBlank() && !stripeApiKey.contains("placeholder");
    }
}
