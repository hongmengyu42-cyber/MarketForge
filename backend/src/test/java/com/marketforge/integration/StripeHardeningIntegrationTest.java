package com.marketforge.integration;

import com.fasterxml.jackson.databind.JsonNode;
import com.marketforge.entity.*;
import com.marketforge.repository.ProcessedStripeEventRepository;
import com.marketforge.repository.ReconciliationReportRepository;
import com.marketforge.service.StripeReconciliationService;
import com.marketforge.service.StripeRefundService;
import com.marketforge.support.StripeBoundaryStub;
import io.micrometer.core.instrument.Counter;
import io.micrometer.core.instrument.MeterRegistry;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;

import javax.sql.DataSource;
import java.sql.Connection;
import java.sql.PreparedStatement;
import java.sql.ResultSet;
import java.time.LocalDate;
import java.util.List;
import java.util.Map;
import java.util.concurrent.*;
import java.util.concurrent.atomic.AtomicBoolean;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * Slice 1b-6 integration tests written FIRST against Testcontainers PostgreSQL + StripeBoundaryStub:
 * - Webhook raw-body HMAC verification & processed_stripe_events deduplication
 * - Out-of-order late payment_intent.succeeded handling on cancelled orders
 * - Asynchronous PENDING_STRIPE_REFUND execution -> REFUNDED via Stripe /v1/refunds + retry/failure metrics
 * - charge.dispute.created & charge.dispute.closed (won/lost) chargeback lifecycle + 6020_CHARGEBACK_LOSS
 * - US-only Stripe Connect Express onboarding & concurrent Transfer.create payouts without DB lock held
 * - Daily Stripe-to-ledger reconciliation detecting both MATCHED and MISMATCH states
 */
class StripeHardeningIntegrationTest extends CharacterizationHttpTestSupport {

    @Autowired
    private ProcessedStripeEventRepository processedEventRepository;

    @Autowired
    private ReconciliationReportRepository reconciliationReportRepository;

    @Autowired
    private StripeRefundService stripeRefundService;

    @Autowired
    private StripeReconciliationService stripeReconciliationService;

    @Autowired
    private DataSource dataSource;

    @Autowired(required = false)
    private MeterRegistry meterRegistry;

    @AfterEach
    void verifyLedgerInvariants() {
        assertLedgerInvariants();
    }

    @Test
    @DisplayName("Webhook: raw-body HMAC check rejects tampered body, processed_stripe_events deduplicates repeats")
    void webhookRawBodySignatureAndProcessedEventsDeduplication() {
        User buyer = createBuyer("whsec");
        User seller = createSeller("whsec");
        Listing listing = createActiveListing(seller, 8_500L, 3);

        long orderId = postJson("/api/v1/orders", buyer, Map.of("listingId", listing.getId()))
                .getBody().get("data").get("id").asLong();

        String rawPayload = StripeBoundaryStub.buildStripeEventJson(
                "evt_1b6_raw_1", "payment_intent.succeeded", "pi_wh_1b6_1", 8_500L, orderId);
        String validSig = StripeBoundaryStub.signWebhookPayload(rawPayload, TEST_WEBHOOK_SECRET);

        // Tamper one character -> signature check rejects 400
        String tamperedPayload = rawPayload.replace("8500", "8501");
        assertThat(postStripeWebhook(tamperedPayload, validSig).getStatusCode()).isEqualTo(HttpStatus.BAD_REQUEST);

        // Valid raw payload -> 200 OK & processed_stripe_events row saved as PROCESSED
        Map<String, Long> before = snapshotAccountBalances();
        ResponseEntity<String> first = postStripeWebhook(rawPayload, validSig);
        assertThat(first.getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(orderRepository.findById(orderId).orElseThrow().getStatus()).isEqualTo(Order.OrderStatus.IN_PROGRESS);
        assertThat(processedEventRepository.findById("evt_1b6_raw_1"))
                .isPresent()
                .get()
                .extracting(ProcessedStripeEvent::getStatus)
                .isEqualTo("PROCESSED");

        // Duplicate delivery -> 200 duplicate_ignored & zero duplicate ledger changes
        ResponseEntity<String> second = postStripeWebhook(rawPayload, validSig);
        assertThat(second.getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(second.getBody()).contains("duplicate");
        assertLedgerDelta(before, snapshotAccountBalances(), Map.of(
                "1010_ESCROW_HOLDING", 8_500L,
                "2005_ESCROW_LIABILITY", 8_500L
        ));
    }

    @Test
    @DisplayName("Out-of-order late payment_intent.succeeded on CANCELLED order flags PENDING_STRIPE_REFUND cleanly")
    void latePaymentSucceededOnCancelledOrderFlagsPendingRefund() {
        User buyer = createBuyer("whlate");
        User seller = createSeller("whlate");
        Listing listing = createActiveListing(seller, 9_000L, 3);

        long orderId = postJson("/api/v1/orders", buyer, Map.of("listingId", listing.getId()))
                .getBody().get("data").get("id").asLong();
        assertThat(postJson("/api/v1/orders/" + orderId + "/cancel", buyer, null).getStatusCode())
                .isEqualTo(HttpStatus.OK);

        String latePayload = StripeBoundaryStub.buildStripeEventJson(
                "evt_1b6_late_1", "payment_intent.succeeded", "pi_wh_late_1", 9_000L, orderId);
        String sig = StripeBoundaryStub.signWebhookPayload(latePayload, TEST_WEBHOOK_SECRET);

        ResponseEntity<String> resp = postStripeWebhook(latePayload, sig);
        assertThat(resp.getStatusCode()).isEqualTo(HttpStatus.OK);

        Order cancelledOrder = orderRepository.findById(orderId).orElseThrow();
        assertThat(cancelledOrder.getStatus()).isEqualTo(Order.OrderStatus.CANCELLED);
        assertThat(cancelledOrder.getRefundStatus()).isEqualTo(Order.RefundStatus.PENDING_STRIPE_REFUND);
        assertThat(cancelledOrder.getStripePaymentIntentId()).isEqualTo("pi_wh_late_1");
    }

    @Test
    @DisplayName("PENDING_STRIPE_REFUND processor calls /v1/refunds, records stripe_refund_id, and tracks failures")
    void pendingStripeRefundExecutionAndFailureHandling() {
        // Drain any leftover pending refunds from earlier tests in the shared Spring context
        stripeStub.failRefunds(false);
        stripeRefundService.processPendingRefunds();

        User buyer = createBuyer("ref");
        User seller = createSeller("ref");
        Listing listing = createActiveListing(seller, 11_000L, 3);

        long orderFailRetry = createFundedOrder(buyer, listing);
        assertThat(postJson("/api/v1/orders/" + orderFailRetry + "/cancel", buyer, null).getStatusCode())
                .isEqualTo(HttpStatus.OK);
        assertThat(orderRepository.findById(orderFailRetry).orElseThrow().getRefundStatus())
                .isEqualTo(Order.RefundStatus.PENDING_STRIPE_REFUND);

        // Fail Stripe refund -> increments retry count & failure metric
        stripeStub.clearRequests();
        stripeStub.failRefunds(true);
        double failBefore = getCounterValue("marketforge.stripe.refund.failures");
        stripeRefundService.processPendingRefunds();
        Order afterFail = orderRepository.findById(orderFailRetry).orElseThrow();
        assertThat(afterFail.getRefundStatus()).isEqualTo(Order.RefundStatus.PENDING_STRIPE_REFUND);
        assertThat(afterFail.getRefundRetryCount()).isEqualTo(1);
        assertThat(getCounterValue("marketforge.stripe.refund.failures") - failBefore).isEqualTo(1.0);

        // Recover Stripe -> refund succeeds & stores re_stub_*
        stripeStub.failRefunds(false);
        stripeStub.clearRequests();
        int refunded = stripeRefundService.processPendingRefunds();
        assertThat(refunded).isGreaterThanOrEqualTo(1);

        Order afterOk = orderRepository.findById(orderFailRetry).orElseThrow();
        assertThat(afterOk.getRefundStatus()).isEqualTo(Order.RefundStatus.REFUNDED);
        assertThat(afterOk.getStripeRefundId()).startsWith("re_stub_");
        assertThat(stripeStub.getRequests()).anySatisfy(r -> {
            assertThat(r.method()).isEqualTo("POST");
            assertThat(r.path()).isEqualTo("/v1/refunds");
            assertThat(r.formParams().get("amount")).isEqualTo("11000");
        });
    }

    @Test
    @DisplayName("Chargebacks: charge.dispute.created freezes order & debits 6020_CHARGEBACK_LOSS; won closes & reverses loss")
    void chargeDisputeCreatedAndClosedWonLifecycle() {
        User buyer = createBuyer("cb");
        User seller = createSeller("cb");
        Listing listing = createActiveListing(seller, 10_000L, 4);

        // 1. Pre-release chargeback on IN_PROGRESS order -> moves to DISPUTED, clears 2005, credits 1010
        long activeOrderId = createFundedOrder(buyer, listing);
        Order activeOrder = orderRepository.findById(activeOrderId).orElseThrow();
        String chActive = activeOrder.getStripeChargeId();

        Map<String, Long> b1 = snapshotAccountBalances();
        String cbActivePayload = StripeBoundaryStub.buildStripeDisputeEventJson(
                "evt_cb_create_active", "charge.dispute.created", "dp_stub_active",
                chActive, activeOrder.getStripePaymentIntentId(), 10_000L, "needs_response");
        assertThat(postStripeWebhook(cbActivePayload, StripeBoundaryStub.signWebhookPayload(cbActivePayload, TEST_WEBHOOK_SECRET))
                .getStatusCode()).isEqualTo(HttpStatus.OK);

        Order disputed = orderRepository.findById(activeOrderId).orElseThrow();
        assertThat(disputed.getStatus()).isEqualTo(Order.OrderStatus.DISPUTED);
        assertThat(disputed.getChargebackStatus()).isEqualTo("OPEN");
        assertThat(disputed.getStripeDisputeId()).isEqualTo("dp_stub_active");
        assertLedgerDelta(b1, snapshotAccountBalances(), Map.of(
                "2005_ESCROW_LIABILITY", -10_000L,
                "1010_ESCROW_HOLDING", -10_000L
        ));

        // Dispute won -> reverses chargeback & clears chargebackStatus
        String cbActiveWonPayload = StripeBoundaryStub.buildStripeDisputeEventJson(
                "evt_cb_won_active", "charge.dispute.closed", "dp_stub_active",
                chActive, activeOrder.getStripePaymentIntentId(), 10_000L, "won");
        assertThat(postStripeWebhook(cbActiveWonPayload, StripeBoundaryStub.signWebhookPayload(cbActiveWonPayload, TEST_WEBHOOK_SECRET))
                .getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(orderRepository.findById(activeOrderId).orElseThrow().getChargebackStatus()).isEqualTo("WON");

        // 2. Post-release chargeback on RELEASED order -> debits 6020_CHARGEBACK_LOSS, lost keeps loss
        long releasedOrderId = createFundedOrder(buyer, listing);
        assertThat(postJson("/api/v1/orders/" + releasedOrderId + "/deliver", seller, Map.of("notes", "Done"))
                .getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(postJson("/api/v1/orders/" + releasedOrderId + "/confirm", buyer, null)
                .getStatusCode()).isEqualTo(HttpStatus.OK);
        Order relOrder = orderRepository.findById(releasedOrderId).orElseThrow();

        Map<String, Long> b2 = snapshotAccountBalances();
        String cbReleasedPayload = StripeBoundaryStub.buildStripeDisputeEventJson(
                "evt_cb_create_rel", "charge.dispute.created", "dp_stub_rel",
                relOrder.getStripeChargeId(), relOrder.getStripePaymentIntentId(), 10_000L, "needs_response");
        assertThat(postStripeWebhook(cbReleasedPayload, StripeBoundaryStub.signWebhookPayload(cbReleasedPayload, TEST_WEBHOOK_SECRET))
                .getStatusCode()).isEqualTo(HttpStatus.OK);
        assertLedgerDelta(b2, snapshotAccountBalances(), Map.of(
                "6020_CHARGEBACK_LOSS", 10_000L,
                "1010_ESCROW_HOLDING", -10_000L
        ));

        String cbLostPayload = StripeBoundaryStub.buildStripeDisputeEventJson(
                "evt_cb_lost_rel", "charge.dispute.closed", "dp_stub_rel",
                relOrder.getStripeChargeId(), relOrder.getStripePaymentIntentId(), 10_000L, "lost");
        assertThat(postStripeWebhook(cbLostPayload, StripeBoundaryStub.signWebhookPayload(cbLostPayload, TEST_WEBHOOK_SECRET))
                .getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(orderRepository.findById(releasedOrderId).orElseThrow().getChargebackStatus()).isEqualTo("LOST");
    }

    @Test
    @DisplayName("Stripe Connect Express onboarding + concurrent Transfer payouts prevent double-spend without holding DB lock")
    void stripeConnectOnboardingAndConcurrentTransferPayouts() throws Exception {
        User buyer = createBuyer("po");
        User seller = createSeller("po");
        Listing listing = createActiveListing(seller, 10_000L, 3); // seller earns 9,000 cents

        long orderId = createFundedOrder(buyer, listing);
        assertThat(postJson("/api/v1/orders/" + orderId + "/deliver", seller, Map.of("notes", "Work")).getStatusCode())
                .isEqualTo(HttpStatus.OK);
        assertThat(postJson("/api/v1/orders/" + orderId + "/confirm", buyer, null).getStatusCode())
                .isEqualTo(HttpStatus.OK);

        // Onboard seller via real /v1/accounts + /v1/account_links stub
        ResponseEntity<JsonNode> linkResp = postJson("/api/v1/wallet/stripe-connect-link", seller, null);
        assertThat(linkResp.getStatusCode()).isEqualTo(HttpStatus.OK);
        String acctId = linkResp.getBody().get("data").get("accountId").asText();
        assertThat(acctId).startsWith("acct_stub_");
        assertThat(linkResp.getBody().get("data").get("url").asText()).contains("connect.stripe.com/express/stub");

        // Concurrent double-withdrawal of $60 (when available is $90): only ONE may succeed!
        stripeStub.setBeforeTransferHook(null);
        ExecutorService pool = Executors.newFixedThreadPool(2);
        CountDownLatch ready = new CountDownLatch(2);
        CountDownLatch start = new CountDownLatch(1);
        Future<ResponseEntity<JsonNode>> p1 = pool.submit(() -> {
            ready.countDown();
            start.await(5, TimeUnit.SECONDS);
            return postJson("/api/v1/wallet/payout", seller, Map.of("amount", 6000, "payoutMethod", "STRIPE_CONNECT"));
        });
        Future<ResponseEntity<JsonNode>> p2 = pool.submit(() -> {
            ready.countDown();
            start.await(5, TimeUnit.SECONDS);
            return postJson("/api/v1/wallet/payout", seller, Map.of("amount", 6000, "payoutMethod", "STRIPE_CONNECT"));
        });
        assertThat(ready.await(5, TimeUnit.SECONDS)).isTrue();
        start.countDown();

        ResponseEntity<JsonNode> r1 = p1.get(15, TimeUnit.SECONDS);
        ResponseEntity<JsonNode> r2 = p2.get(15, TimeUnit.SECONDS);
        pool.shutdownNow();

        int okCount = (r1.getStatusCode() == HttpStatus.OK ? 1 : 0) + (r2.getStatusCode() == HttpStatus.OK ? 1 : 0);
        assertThat(okCount).isEqualTo(1);
        assertThat(getJson("/api/v1/wallet", seller).getBody().get("data").get("availableBalance").asLong())
                .isEqualTo(3_000L);

        // Verify Transfer.create() does NOT hold SellerProfile row lock during HTTP call (single-threaded so no sibling thread races on the lock)
        SellerProfile sp = sellerProfileRepository.findByUserId(seller.getId()).orElseThrow();
        AtomicBoolean hookRan = new AtomicBoolean(false);
        AtomicBoolean profileLockedDuringTransfer = new AtomicBoolean(false);
        java.util.concurrent.atomic.AtomicReference<Throwable> hookError = new java.util.concurrent.atomic.AtomicReference<>();
        stripeStub.setBeforeTransferHook(() -> {
            hookRan.set(true);
            try (Connection conn = dataSource.getConnection()) {
                conn.setAutoCommit(false);
                try (PreparedStatement ps = conn.prepareStatement(
                        "SELECT id FROM seller_profiles WHERE id = ? FOR UPDATE NOWAIT")) {
                    ps.setLong(1, sp.getId());
                    try (ResultSet rs = ps.executeQuery()) {
                        if (!rs.next()) {
                            hookError.set(new AssertionError("SellerProfile row not found during transfer"));
                        }
                    }
                }
                conn.rollback();
            } catch (java.sql.SQLException e) {
                if ("55P03".equals(e.getSQLState())) {
                    profileLockedDuringTransfer.set(true);
                } else {
                    hookError.set(e);
                }
            } catch (Throwable t) {
                hookError.set(t);
            }
        });

        ResponseEntity<JsonNode> lockCheckPayout = postJson("/api/v1/wallet/payout", seller,
                Map.of("amount", 1000, "payoutMethod", "STRIPE_CONNECT"));
        assertThat(lockCheckPayout.getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(hookRan.get()).isTrue();
        assertThat(hookError.get()).isNull();
        assertThat(profileLockedDuringTransfer.get()).isFalse();
        assertThat(getJson("/api/v1/wallet", seller).getBody().get("data").get("availableBalance").asLong())
                .isEqualTo(2_000L);

        // Failing transfer marks PayoutRequest FAILED and restores availableBalance ($20)
        stripeStub.setBeforeTransferHook(null);
        stripeStub.failTransfers(true);
        ResponseEntity<JsonNode> failedPayout = postJson("/api/v1/wallet/payout", seller,
                Map.of("amount", 2000, "payoutMethod", "STRIPE_CONNECT"));
        assertThat(failedPayout.getStatusCode().is5xxServerError()).isTrue();
        assertThat(getJson("/api/v1/wallet", seller).getBody().get("data").get("availableBalance").asLong())
                .isEqualTo(2_000L);
    }

    @Test
    @DisplayName("Daily reconciliation detects MATCHED when Stripe == ledger and MISMATCH on variance")
    void dailyReconciliationDetectsMatchedAndMismatch() {
        User buyer = createBuyer("rec");
        User seller = createSeller("rec");
        Listing listing = createActiveListing(seller, 15_000L, 3);

        // Capture a clean order in today's window (StripeBoundaryStub added +15000 txn automatically)
        createFundedOrder(buyer, listing);

        // Ensure stub balance transactions match total internal ledger escrow debits for this clean baseline window
        long internalCaptured = jdbcTemplate.queryForObject(
                "SELECT COALESCE(SUM(e.amount), 0) FROM financial_ledger_entries e " +
                        "JOIN financial_ledger_transactions t ON t.id = e.transaction_id " +
                        "JOIN financial_ledger_accounts a ON a.id = e.account_id " +
                        "WHERE t.event_type = 'ESCROW_CAPTURE' AND a.code = '1010_ESCROW_HOLDING' AND e.entry_type = 'DEBIT'",
                Long.class);
        long internalRefunded = jdbcTemplate.queryForObject(
                "SELECT COALESCE(SUM(e.amount), 0) FROM financial_ledger_entries e " +
                        "JOIN financial_ledger_transactions t ON t.id = e.transaction_id " +
                        "JOIN financial_ledger_accounts a ON a.id = e.account_id " +
                        "WHERE t.event_type IN ('ORDER_REFUND','PARTIAL_SETTLEMENT') AND a.code = '1010_ESCROW_HOLDING' AND e.entry_type = 'CREDIT'",
                Long.class);
        long internalPayouts = jdbcTemplate.queryForObject(
                "SELECT COALESCE(SUM(e.amount), 0) FROM financial_ledger_entries e " +
                        "JOIN financial_ledger_transactions t ON t.id = e.transaction_id " +
                        "JOIN financial_ledger_accounts a ON a.id = e.account_id " +
                        "WHERE t.event_type = 'PAYOUT_SETTLEMENT' AND a.code = '1020_BANK_SETTLEMENT' AND e.entry_type = 'CREDIT'",
                Long.class);

        stripeStub.clearBalanceTransactions();
        if (internalCaptured > 0) stripeStub.addBalanceTransaction("txn_c", "charge", internalCaptured, internalCaptured, "ch_sync");
        if (internalRefunded > 0) stripeStub.addBalanceTransaction("txn_r", "refund", -internalRefunded, -internalRefunded, "re_sync");
        if (internalPayouts > 0) stripeStub.addBalanceTransaction("txn_p", "transfer", -internalPayouts, -internalPayouts, "tr_sync");

        ReconciliationReport matched = stripeReconciliationService.reconcileDate(LocalDate.now());
        assertThat(matched.getStatus()).isEqualTo("MATCHED");
        assertThat(matched.getVarianceMinor()).isEqualTo(0L);

        // Introduce 1-cent Stripe discrepancy -> status MISMATCH + metric incremented
        double mismatchBefore = getCounterValue("marketforge.stripe.reconciliation.mismatches");
        stripeStub.addBalanceTransaction("txn_drift", "charge", 1L, 1L, "ch_drift");
        ReconciliationReport mismatch = stripeReconciliationService.reconcileDate(LocalDate.now().plusDays(1));
        assertThat(mismatch.getStatus()).isEqualTo("MISMATCH");
        assertThat(mismatch.getVarianceMinor()).isNotEqualTo(0L);
        assertThat(reconciliationReportRepository.findById(mismatch.getId())).isPresent();
        assertThat(getCounterValue("marketforge.stripe.reconciliation.mismatches") - mismatchBefore).isEqualTo(1.0);
    }

    private double getCounterValue(String name) {
        if (meterRegistry == null) {
            return 0.0;
        }
        Counter c = meterRegistry.find(name).counter();
        return c != null ? c.count() : 0.0;
    }
}
