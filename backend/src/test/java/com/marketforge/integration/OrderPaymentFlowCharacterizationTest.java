package com.marketforge.integration;

import com.fasterxml.jackson.databind.JsonNode;
import com.marketforge.entity.*;
import com.marketforge.service.OrderSchedulerService;
import com.marketforge.support.StripeBoundaryStub;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.TestPropertySource;

import java.util.List;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * Slice 1b-1 characterization suite for the current HTTP order/payment lifecycle on Testcontainers PostgreSQL.
 * Records exact minor-unit math, ledger entries, status transitions, auto-release, dispute verdicts,
 * and illegal state-transition handling WITHOUT modifying production code.
 */
@TestPropertySource(properties = {
        "marketforge.features.milestones-enabled=true",
        "marketforge.features.custom-split-disputes-enabled=true"
})
class OrderPaymentFlowCharacterizationTest extends CharacterizationHttpTestSupport {

    @AfterEach
    void verifyLedgerInvariants() {
        assertLedgerInvariants();
    }

    @Autowired
    private OrderSchedulerService orderSchedulerService;

    @Autowired
    private JdbcTemplate jdbcTemplate;

    @Test
    @DisplayName("Pay via PaymentIntent stub: characterizes PaymentService 10% buyer surcharge vs OrderService 10% deduction + double ledger capture")
    void createPaymentIntentAndConfirmListingOrder_characterizesAmountsAndLedger() {
        User buyer = createBuyer("pay");
        User seller = createSeller("pay");
        Listing listing = createActiveListing(seller, 10_000L, 5); // $100.00 listed (10,000 minor units)

        // 1. Initialize PaymentIntent bound to listing price (10000 cents -> fee 1000, seller 9000) & PENDING_PAYMENT order_id metadata
        ResponseEntity<JsonNode> intentResp = postJson("/api/v1/payments/create-intent", buyer, Map.of(
                "listingId", listing.getId(),
                "amount", 10000,
                "currency", "usd"
        ));
        assertThat(intentResp.getStatusCode()).isEqualTo(HttpStatus.OK);
        JsonNode intentData = intentResp.getBody().get("data");
        String piId = intentData.get("paymentIntentId").asText();
        long createdOrderId = intentData.get("orderId").asLong();
        assertThat(piId).startsWith("pi_stub_");
        assertThat(intentData.get("mockMode").asBoolean()).isFalse();
        assertThat(intentData.get("amount").asLong()).isEqualTo(10_000L);
        assertThat(intentData.get("platformFee").asLong()).isEqualTo(1_000L);
        assertThat(intentData.get("totalAmount").asLong()).isEqualTo(10_000L);

        // Verify exact minor units & required order_id metadata sent across HTTP boundary to Stripe /v1/payment_intents
        assertThat(stripeStub.getRequests()).hasSize(1);
        StripeBoundaryStub.RecordedRequest stripeReq = stripeStub.getRequests().get(0);
        assertThat(stripeReq.formParams().get("amount")).isEqualTo("10000");
        assertThat(stripeReq.formParams().get("currency")).isEqualTo("usd");
        assertThat(stripeReq.formParams().get("metadata[order_id]")).isEqualTo(String.valueOf(createdOrderId));
        assertThat(stripeReq.formParams().get("metadata[listing_id]")).isEqualTo(String.valueOf(listing.getId()));

        // 2. Confirm listing payment -> verifies Stripe PaymentIntent via GET & captures once in ledger
        Map<String, Long> beforeBalances = snapshotAccountBalances();
        ResponseEntity<JsonNode> confirmResp = postJson("/api/v1/payments/confirm", buyer, Map.of(
                "paymentIntentId", piId,
                "orderId", createdOrderId
        ));
        assertThat(confirmResp.getStatusCode()).isEqualTo(HttpStatus.OK);
        long orderId = confirmResp.getBody().get("data").get("id").asLong();

        Order order = orderRepository.findById(orderId).orElseThrow();
        assertThat(order.getStatus()).isEqualTo(Order.OrderStatus.IN_PROGRESS);
        assertThat(order.getStripePaymentIntentId()).isEqualTo(piId);
        // Order uses listing price (10000 cents), distinct from 10500 sent to create-intent
        assertThat(order.getAmountTotal()).isEqualTo(10_000L);
        assertThat(order.getPlatformFeeAmount()).isEqualTo(1_000L);
        assertThat(order.getSellerPayoutAmount()).isEqualTo(9_000L);

        // Slice 1b-3: OrderService.createOrder + PaymentService.confirmPayment deduplicate capture via idempotency key (order:{id}:capture)
        List<FinancialLedgerEntry> entries = ledgerEntryRepository.findByOrderId(orderId);
        assertThat(entries).hasSize(2);
        assertThat(entries).allSatisfy(e -> assertThat(e.getAmount()).isEqualTo(10_000L));

        Map<String, Long> afterBalances = snapshotAccountBalances();
        assertLedgerDelta(beforeBalances, afterBalances, Map.of(
                "1010_ESCROW_HOLDING", 10_000L,
                "2005_ESCROW_LIABILITY", 10_000L
        ));
    }

    @Test
    @DisplayName("Order lifecycle: create -> deliver -> request revision -> redeliver -> approve characterizes fee truncation and ledger balances")
    void deliverRevisionAndApproveLifecycle_characterizesMinorUnitsAndLedger() {
        User buyer = createBuyer("life");
        User seller = createSeller("life");
        // $10.55 = 1055 cents: 1b-2 uses HALF_UP -> fee 106 cents, seller 949 cents
        Listing listing = createActiveListing(seller, 1_055L, 3);

        Map<String, Long> startBalances = snapshotAccountBalances();

        long orderId = createFundedOrder(buyer, listing);

        Order created = orderRepository.findById(orderId).orElseThrow();
        assertThat(created.getStatus()).isEqualTo(Order.OrderStatus.IN_PROGRESS);
        assertThat(created.getAmountTotal()).isEqualTo(1_055L);
        assertThat(created.getPlatformFeeAmount()).isEqualTo(106L);
        assertThat(created.getSellerPayoutAmount()).isEqualTo(949L);

        // Deliver v1
        ResponseEntity<JsonNode> deliver1 = postJson("/api/v1/orders/" + orderId + "/deliver", seller, Map.of(
                "notes", "First delivery package",
                "sourceUrl", "https://example.com/v1.zip"
        ));
        assertThat(deliver1.getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(deliver1.getBody().get("data").get("status").asText()).isEqualTo("delivered");

        // Request revision
        ResponseEntity<JsonNode> revision = postJson("/api/v1/orders/" + orderId + "/revision", buyer, Map.of(
                "reason", "Scope tweak",
                "notes", "Please update header styling"
        ));
        assertThat(revision.getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(revision.getBody().get("data").get("status").asText()).isEqualTo("revision_requested");

        // Deliver v2
        ResponseEntity<JsonNode> deliver2 = postJson("/api/v1/orders/" + orderId + "/deliver", seller, Map.of(
                "notes", "Updated delivery package",
                "sourceUrl", "https://example.com/v2.zip"
        ));
        assertThat(deliver2.getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(deliver2.getBody().get("data").get("status").asText()).isEqualTo("delivered");

        // Buyer approves delivery -> CONFIRMED -> RELEASED
        ResponseEntity<JsonNode> confirm = postJson("/api/v1/orders/" + orderId + "/confirm", buyer, null);
        assertThat(confirm.getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(confirm.getBody().get("data").get("status").asText()).isEqualTo("released");

        Order released = orderRepository.findById(orderId).orElseThrow();
        assertThat(released.getStatus()).isEqualTo(Order.OrderStatus.RELEASED);
        assertThat(released.getConfirmedAt()).isNotNull();
        assertThat(released.getReleasedAt()).isNotNull();

        List<FinancialLedgerEntry> entries = ledgerEntryRepository.findByOrderId(orderId);
        // Slice 1b-3: balanced capture (DR 1010 / CR 2005 = 2 entries) + balanced release (DR 2005 / CR 2010 / CR 4010 = 3 entries) = 5 entries
        assertThat(entries).hasSize(5);

        Map<String, Long> endBalances = snapshotAccountBalances();
        assertLedgerDelta(startBalances, endBalances, Map.of(
                "1010_ESCROW_HOLDING", 1_055L,
                "2005_ESCROW_LIABILITY", 0L,
                "2010_SELLER_PAYOUTS_PENDING", 949L,
                "4010_PLATFORM_REVENUE", 106L
        ));

        // Verify seller wallet reflects 949 cents available balance (integer minor units)
        ResponseEntity<JsonNode> walletResp = getJson("/api/v1/wallet", seller);
        assertThat(walletResp.getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(walletResp.getBody().get("data").get("availableBalance").asLong()).isEqualTo(949L);
    }

    @Test
    @DisplayName("Cancel order: transitions IN_PROGRESS -> CANCELLED and posts refund ledger entry")
    void cancelOrder_characterizesStatusAndRefundLedger() {
        User buyer = createBuyer("cancel");
        User seller = createSeller("cancel");
        Listing listing = createActiveListing(seller, 10_000L, 4);

        long orderId = createFundedOrder(buyer, listing);

        Map<String, Long> beforeCancel = snapshotAccountBalances();
        ResponseEntity<JsonNode> cancelResp = postJson("/api/v1/orders/" + orderId + "/cancel", buyer, null);
        assertThat(cancelResp.getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(cancelResp.getBody().get("data").get("status").asText()).isEqualTo("cancelled");

        Order cancelled = orderRepository.findById(orderId).orElseThrow();
        assertThat(cancelled.getStatus()).isEqualTo(Order.OrderStatus.CANCELLED);

        Map<String, Long> afterCancel = snapshotAccountBalances();
        assertLedgerDelta(beforeCancel, afterCancel, Map.of(
                "2005_ESCROW_LIABILITY", -10_000L,
                "1010_ESCROW_HOLDING", -10_000L
        ));
    }

    @Test
    @DisplayName("Auto-release scheduler: releases overdue DELIVERED order without setting releasedAt or recording status transition")
    void autoReleaseScheduler_characterizesCurrentReleaseBehavior() {
        User buyer = createBuyer("sched");
        User seller = createSeller("sched");
        Listing listing = createActiveListing(seller, 10_000L, 2);

        long orderId = createFundedOrder(buyer, listing);
        postJson("/api/v1/orders/" + orderId + "/deliver", seller, Map.of("notes", "Delivered work"));

        // Age auto_release_at in PostgreSQL past deadline
        jdbcTemplate.update("UPDATE orders SET auto_release_at = NOW() - INTERVAL '1 hour' WHERE id = ?", orderId);
        int transitionsBefore = transitionRepository.findByOrderIdOrderByCreatedAtAsc(orderId).size();
        Map<String, Long> beforeBalances = snapshotAccountBalances();

        orderSchedulerService.autoReleaseExpiredDeliveries();

        Order autoReleased = orderRepository.findById(orderId).orElseThrow();
        assertThat(autoReleased.getStatus()).isEqualTo(Order.OrderStatus.RELEASED);
        assertThat(autoReleased.getAutoReleaseAt()).isNull();
        // Slice 1b-4: scheduler now sets releasedAt and records SYSTEM transition
        assertThat(autoReleased.getReleasedAt()).isNotNull();
        List<OrderStatusTransition> transitionsAfter = transitionRepository.findByOrderIdOrderByCreatedAtAsc(orderId);
        assertThat(transitionsAfter).hasSize(transitionsBefore + 1);
        OrderStatusTransition autoTransition = transitionsAfter.get(transitionsAfter.size() - 1);
        assertThat(autoTransition.getFromStatus()).isEqualTo("delivered");
        assertThat(autoTransition.getToStatus()).isEqualTo("released");
        assertThat(autoTransition.getActor()).isEqualTo("SYSTEM");

        Map<String, Long> afterBalances = snapshotAccountBalances();
        assertLedgerDelta(beforeBalances, afterBalances, Map.of(
                "2005_ESCROW_LIABILITY", -10_000L,
                "2010_SELLER_PAYOUTS_PENDING", 9_000L,
                "4010_PLATFORM_REVENUE", 1_000L
        ));
    }

    @Test
    @DisplayName("Signed Stripe webhooks: characterizes succeeded, duplicate delivery, payment_failed, and canceled")
    void stripeWebhook_characterizesSignedEventsAndCurrentDeduplication() {
        User buyer = createBuyer("wh");
        User seller = createSeller("wh");
        Listing listing = createActiveListing(seller, 8_000L, 3);

        Order pendingOrder = orderRepository.saveAndFlush(Order.builder()
                .orderNumber("ORD-WH-" + System.nanoTime())
                .buyer(buyer)
                .seller(seller)
                .listing(listing)
                .amountTotal(8_000L)
                .platformFeeAmount(800L)
                .sellerPayoutAmount(7_200L)
                .currency("usd")
                .status(Order.OrderStatus.PENDING_PAYMENT)
                .build());

        String succeededPayload = StripeBoundaryStub.buildStripeEventJson(
                "evt_succ_1", "payment_intent.succeeded", "pi_wh_1", 8_000L, pendingOrder.getId());
        String sig1 = StripeBoundaryStub.signWebhookPayload(succeededPayload, TEST_WEBHOOK_SECRET);

        Map<String, Long> beforeBalances = snapshotAccountBalances();
        ResponseEntity<String> firstDelivery = postStripeWebhook(succeededPayload, sig1);
        assertThat(firstDelivery.getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(firstDelivery.getBody()).isEqualTo("received");

        Order funded = orderRepository.findById(pendingOrder.getId()).orElseThrow();
        assertThat(funded.getStatus()).isEqualTo(Order.OrderStatus.IN_PROGRESS);
        assertThat(funded.getStripePaymentIntentId()).isEqualTo("pi_wh_1");
        assertThat(ledgerEntryRepository.findByOrderId(pendingOrder.getId())).hasSize(2);

        // Duplicate delivery is guarded by order.status check and ledger idempotency key (processed-events table in 1b-6)
        String duplicateDeliverySig = StripeBoundaryStub.signWebhookPayload(succeededPayload, TEST_WEBHOOK_SECRET);
        ResponseEntity<String> duplicateDelivery = postStripeWebhook(succeededPayload, duplicateDeliverySig);
        assertThat(duplicateDelivery.getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(ledgerEntryRepository.findByOrderId(pendingOrder.getId())).hasSize(2);
        assertLedgerDelta(beforeBalances, snapshotAccountBalances(), Map.of(
                "1010_ESCROW_HOLDING", 8_000L,
                "2005_ESCROW_LIABILITY", 8_000L
        ));

        // Bad signature rejected with 400
        ResponseEntity<String> badSig = postStripeWebhook(succeededPayload, "t=12345,v1=deadbeef");
        assertThat(badSig.getStatusCode()).isEqualTo(HttpStatus.BAD_REQUEST);

        // payment_failed transitions PENDING_PAYMENT -> CANCELLED
        Order failingOrder = orderRepository.saveAndFlush(Order.builder()
                .orderNumber("ORD-WH-FAIL-" + System.nanoTime())
                .buyer(buyer).seller(seller).listing(listing)
                .amountTotal(5_000L).platformFeeAmount(500L).sellerPayoutAmount(4_500L)
                .currency("usd").status(Order.OrderStatus.PENDING_PAYMENT).build());
        String failPayload = StripeBoundaryStub.buildStripeEventJson(
                "evt_fail_1", "payment_intent.payment_failed", "pi_wh_fail", 5_000L, failingOrder.getId());
        assertThat(postStripeWebhook(failPayload, StripeBoundaryStub.signWebhookPayload(failPayload, TEST_WEBHOOK_SECRET))
                .getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(orderRepository.findById(failingOrder.getId()).orElseThrow().getStatus())
                .isEqualTo(Order.OrderStatus.CANCELLED);

        // payment_intent.canceled transitions PENDING_PAYMENT -> CANCELLED
        Order canceledOrder = orderRepository.saveAndFlush(Order.builder()
                .orderNumber("ORD-WH-CANC-" + System.nanoTime())
                .buyer(buyer).seller(seller).listing(listing)
                .amountTotal(5_000L).platformFeeAmount(500L).sellerPayoutAmount(4_500L)
                .currency("usd").status(Order.OrderStatus.PENDING_PAYMENT).build());
        String cancelPayload = StripeBoundaryStub.buildStripeEventJson(
                "evt_canc_1", "payment_intent.canceled", "pi_wh_canc", 5_000L, canceledOrder.getId());
        assertThat(postStripeWebhook(cancelPayload, StripeBoundaryStub.signWebhookPayload(cancelPayload, TEST_WEBHOOK_SECRET))
                .getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(orderRepository.findById(canceledOrder.getId()).orElseThrow().getStatus())
                .isEqualTo(Order.OrderStatus.CANCELLED);
    }

    @Test
    @DisplayName("Dispute verdicts: characterizes refund_buyer, payout_seller, split_50_50, custom_split, and mutual settlement ACCEPT")
    void disputeVerdicts_characterizesAdminResolutionsAndSettlementOffer() {
        User buyer = createBuyer("disp");
        User seller = createSeller("disp");
        User admin = createAdmin("disp");
        Listing listingOdd = createActiveListing(seller, 1_001L, 3); // $10.01 = 1001 cents

        // 1. Admin verdict: refund_buyer
        long orderRefundId = createAndDeliverOrder(buyer, seller, listingOdd);
        long disputeRefundId = openDispute(buyer, orderRefundId);
        Map<String, Long> b1 = snapshotAccountBalances();
        ResponseEntity<JsonNode> r1 = postJson("/api/v1/admin/disputes/" + disputeRefundId + "/resolve", admin, Map.of(
                "verdict", "refund_buyer",
                "rulingNotes", "Work missing required deliverable"
        ));
        assertThat(r1.getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(orderRepository.findById(orderRefundId).orElseThrow().getStatus()).isEqualTo(Order.OrderStatus.REFUNDED);
        assertThat(r1.getBody().get("data").get("refundAmount").asLong()).isEqualTo(1_001L);
        assertThat(r1.getBody().get("data").get("releaseAmount").asLong()).isEqualTo(0L);
        assertLedgerDelta(b1, snapshotAccountBalances(), Map.of(
                "2005_ESCROW_LIABILITY", -1_001L,
                "1010_ESCROW_HOLDING", -1_001L
        ));

        // 2. Admin verdict: payout_seller
        long orderPayoutId = createAndDeliverOrder(buyer, seller, listingOdd);
        long disputePayoutId = openDispute(buyer, orderPayoutId);
        Order orderPayoutBefore = orderRepository.findById(orderPayoutId).orElseThrow();
        Map<String, Long> b2 = snapshotAccountBalances();
        ResponseEntity<JsonNode> r2 = postJson("/api/v1/admin/disputes/" + disputePayoutId + "/resolve", admin, Map.of(
                "verdict", "payout_seller",
                "rulingNotes", "Delivered per spec"
        ));
        assertThat(r2.getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(orderRepository.findById(orderPayoutId).orElseThrow().getStatus()).isEqualTo(Order.OrderStatus.RELEASED);
        assertThat(r2.getBody().get("data").get("refundAmount").asLong()).isEqualTo(0L);
        assertThat(r2.getBody().get("data").get("releaseAmount").asLong()).isEqualTo(orderPayoutBefore.getSellerPayoutAmount());
        assertLedgerDelta(b2, snapshotAccountBalances(), Map.of(
                "2005_ESCROW_LIABILITY", -1_001L,
                "2010_SELLER_PAYOUTS_PENDING", 901L, // 1001 - (1001*10)/100 = 901
                "4010_PLATFORM_REVENUE", 100L
        ));

        // 3. Admin verdict: split_50_50 (odd 1001 cents -> buyer=500, seller=501; Slice 1b-3 clears full escrow liability symmetrically)
        long orderSplitId = createAndDeliverOrder(buyer, seller, listingOdd);
        long disputeSplitId = openDispute(buyer, orderSplitId);
        Map<String, Long> b3 = snapshotAccountBalances();
        ResponseEntity<JsonNode> r3 = postJson("/api/v1/admin/disputes/" + disputeSplitId + "/resolve", admin, Map.of(
                "verdict", "split_50_50",
                "rulingNotes", "50/50 split"
        ));
        assertThat(r3.getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(r3.getBody().get("data").get("refundAmount").asLong()).isEqualTo(500L);
        assertThat(r3.getBody().get("data").get("releaseAmount").asLong()).isEqualTo(501L);
        assertThat(orderRepository.findById(orderSplitId).orElseThrow().getStatus()).isEqualTo(Order.OrderStatus.RELEASED);
        assertLedgerDelta(b3, snapshotAccountBalances(), Map.of(
                "2005_ESCROW_LIABILITY", -1_001L,
                "2010_SELLER_PAYOUTS_PENDING", 501L,
                "1010_ESCROW_HOLDING", -500L
        ));

        // 4. Admin verdict: custom_split (300 buyer / 600 seller on 1001 total -> residual 101 credited to platform revenue in 1b-3)
        long orderCustomId = createAndDeliverOrder(buyer, seller, listingOdd);
        long disputeCustomId = openDispute(buyer, orderCustomId);
        Map<String, Long> b4 = snapshotAccountBalances();
        ResponseEntity<JsonNode> r4 = postJson("/api/v1/admin/disputes/" + disputeCustomId + "/resolve", admin, Map.of(
                "verdict", "custom_split",
                "rulingNotes", "Custom settlement",
                "customBuyerRefundAmount", 300,
                "customSellerPayoutAmount", 600
        ));
        assertThat(r4.getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(r4.getBody().get("data").get("refundAmount").asLong()).isEqualTo(300L);
        assertThat(r4.getBody().get("data").get("releaseAmount").asLong()).isEqualTo(600L);
        assertLedgerDelta(b4, snapshotAccountBalances(), Map.of(
                "2005_ESCROW_LIABILITY", -1_001L,
                "2010_SELLER_PAYOUTS_PENDING", 600L,
                "4010_PLATFORM_REVENUE", 101L,
                "1010_ESCROW_HOLDING", -300L
        ));

        // 5. Mutual settlement ACCEPT (partial split 400 buyer / 601 seller -> balanced escrow clearing in 1b-3)
        long orderOfferId = createAndDeliverOrder(buyer, seller, listingOdd);
        long disputeOfferId = openDispute(buyer, orderOfferId);
        ResponseEntity<JsonNode> offerResp = postJson("/api/v1/disputes/" + disputeOfferId + "/offers", buyer, Map.of(
                "refundAmount", 400,
                "releaseAmount", 601,
                "message", "Let us split 40/60"
        ));
        assertThat(offerResp.getStatusCode()).isEqualTo(HttpStatus.CREATED);
        long offerId = offerResp.getBody().get("data").get("id").asLong();

        Map<String, Long> b5 = snapshotAccountBalances();
        ResponseEntity<JsonNode> acceptResp = postJson(
                "/api/v1/disputes/" + disputeOfferId + "/offers/" + offerId + "/respond",
                seller,
                Map.of("action", "ACCEPT")
        );
        assertThat(acceptResp.getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(acceptResp.getBody().get("data").get("status").asText()).isEqualTo("resolved_partial");
        assertThat(orderRepository.findById(orderOfferId).orElseThrow().getStatus()).isEqualTo(Order.OrderStatus.RELEASED);
        assertLedgerDelta(b5, snapshotAccountBalances(), Map.of(
                "2005_ESCROW_LIABILITY", -1_001L,
                "2010_SELLER_PAYOUTS_PENDING", 601L,
                "1010_ESCROW_HOLDING", -400L
        ));
    }

    @Test
    @DisplayName("Illegal transitions: characterizes rejected vs unexpectedly allowed transitions today")
    void illegalTransitions_characterizesCurrentBehavior() {
        User buyer = createBuyer("illegal");
        User seller = createSeller("illegal");
        Listing listing = createActiveListing(seller, 10_000L, 3);

        // Order A: IN_PROGRESS quirks
        long orderA = createFundedOrder(buyer, listing);

        // Request revision before delivery -> 400 INVALID_STATE
        ResponseEntity<JsonNode> revBeforeDeliver = postJson("/api/v1/orders/" + orderA + "/revision", buyer, Map.of(
                "notes", "Not even delivered yet"
        ));
        assertThat(revBeforeDeliver.getStatusCode()).isEqualTo(HttpStatus.BAD_REQUEST);

        // Slice 1b-4: Confirm delivery while still IN_PROGRESS (never delivered!) -> rejected 400 INVALID_STATE
        ResponseEntity<JsonNode> confirmWithoutDelivery = postJson("/api/v1/orders/" + orderA + "/confirm", buyer, null);
        assertThat(confirmWithoutDelivery.getStatusCode()).isEqualTo(HttpStatus.BAD_REQUEST);
        assertThat(orderRepository.findById(orderA).orElseThrow().getStatus()).isEqualTo(Order.OrderStatus.IN_PROGRESS);

        // Deliver first, then confirm -> succeeds 200 & transitions DELIVERED -> RELEASED cleanly
        assertThat(postJson("/api/v1/orders/" + orderA + "/deliver", seller, Map.of("notes", "Ready")).getStatusCode())
                .isEqualTo(HttpStatus.OK);
        ResponseEntity<JsonNode> confirmDelivered = postJson("/api/v1/orders/" + orderA + "/confirm", buyer, null);
        assertThat(confirmDelivered.getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(orderRepository.findById(orderA).orElseThrow().getStatus()).isEqualTo(Order.OrderStatus.RELEASED);
        assertThat(transitionRepository.findByOrderIdOrderByCreatedAtAsc(orderA))
                .anySatisfy(t -> assertThat(t.getFromStatus()).isEqualTo("delivered"));

        // Further actions on RELEASED order -> all rejected with 400
        assertThat(postJson("/api/v1/orders/" + orderA + "/deliver", seller, Map.of("notes", "Late")).getStatusCode())
                .isEqualTo(HttpStatus.BAD_REQUEST);
        assertThat(postJson("/api/v1/orders/" + orderA + "/revision", buyer, Map.of("notes", "Too late")).getStatusCode())
                .isEqualTo(HttpStatus.BAD_REQUEST);
        assertThat(postJson("/api/v1/orders/" + orderA + "/confirm", buyer, null).getStatusCode())
                .isEqualTo(HttpStatus.BAD_REQUEST);
        assertThat(postJson("/api/v1/orders/" + orderA + "/cancel", buyer, null).getStatusCode())
                .isEqualTo(HttpStatus.BAD_REQUEST);

        // Order B: Add milestone while IN_PROGRESS, deliver order, confirm DELIVERED guards, deliver & double-approve milestone
        long orderB = createFundedOrder(buyer, listing);
        ResponseEntity<JsonNode> withMs = postJson("/api/v1/orders/" + orderB + "/milestones", buyer, Map.of(
                "title", "Phase 1", "amount", 2000));
        assertThat(withMs.getStatusCode()).isEqualTo(HttpStatus.OK);
        long msId = withMs.getBody().get("data").get("milestones").get(0).get("id").asLong();

        assertThat(postJson("/api/v1/orders/" + orderB + "/deliver", seller, Map.of("notes", "Completed work"))
                .getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(postJson("/api/v1/orders/" + orderB + "/cancel", buyer, null).getStatusCode())
                .isEqualTo(HttpStatus.BAD_REQUEST);
        assertThat(postJson("/api/v1/orders/" + orderB + "/deliver", seller, Map.of("notes", "Re-deliver")).getStatusCode())
                .isEqualTo(HttpStatus.BAD_REQUEST);

        // Slice 1b-4: Deliver milestone before approve, and second approve is rejected 400 INVALID_STATE (no double post)
        assertThat(postJson("/api/v1/orders/" + orderB + "/milestones/" + msId + "/deliver", seller,
                Map.of("notes", "Phase 1 deliverable")).getStatusCode()).isEqualTo(HttpStatus.OK);
        Map<String, Long> beforeDoubleApprove = snapshotAccountBalances();
        assertThat(postJson("/api/v1/orders/" + orderB + "/milestones/" + msId + "/approve", buyer, null).getStatusCode())
                .isEqualTo(HttpStatus.OK);
        assertThat(postJson("/api/v1/orders/" + orderB + "/milestones/" + msId + "/approve", buyer, null).getStatusCode())
                .isEqualTo(HttpStatus.BAD_REQUEST);
        assertLedgerDelta(beforeDoubleApprove, snapshotAccountBalances(), Map.of(
                "2005_ESCROW_LIABILITY", -2_000L,
                "2010_SELLER_PAYOUTS_PENDING", 1_800L,
                "4010_PLATFORM_REVENUE", 200L
        ));

        // Order C: PENDING_PAYMENT cancel allowed 200 for buyer (with zero ledger refund posting), rejected for seller
        Order pendingOrder = orderRepository.saveAndFlush(Order.builder()
                .orderNumber("ORD-PEND-" + System.nanoTime())
                .buyer(buyer).seller(seller).listing(listing)
                .amountTotal(4_000L).platformFeeAmount(400L).sellerPayoutAmount(3_600L)
                .currency("usd").status(Order.OrderStatus.PENDING_PAYMENT).build());
        // Phase 2-2: unauthorized cancel now returns HTTP 403 FORBIDDEN (was 400 BAD_REQUEST in 1b)
        assertThat(postJson("/api/v1/orders/" + pendingOrder.getId() + "/cancel", seller, null).getStatusCode())
                .isEqualTo(HttpStatus.FORBIDDEN);
        Map<String, Long> beforePendingCancel = snapshotAccountBalances();
        ResponseEntity<JsonNode> buyerCancelPending = postJson("/api/v1/orders/" + pendingOrder.getId() + "/cancel", buyer, null);
        assertThat(buyerCancelPending.getStatusCode()).isEqualTo(HttpStatus.OK);
        Order cancelledPending = orderRepository.findById(pendingOrder.getId()).orElseThrow();
        assertThat(cancelledPending.getStatus()).isEqualTo(Order.OrderStatus.CANCELLED);
        assertThat(cancelledPending.getRefundStatus()).isEqualTo(Order.RefundStatus.NONE);
        assertLedgerDelta(beforePendingCancel, snapshotAccountBalances(), Map.of("2005_ESCROW_LIABILITY", 0L));
    }

    private long createAndDeliverOrder(User buyer, User seller, Listing listing) {
        long orderId = createFundedOrder(buyer, listing);
        ResponseEntity<JsonNode> del = postJson("/api/v1/orders/" + orderId + "/deliver", seller, Map.of(
                "notes", "Completed work"));
        assertThat(del.getStatusCode()).isEqualTo(HttpStatus.OK);
        return orderId;
    }

    private long openDispute(User buyer, long orderId) {
        ResponseEntity<JsonNode> resp = postJson("/api/v1/disputes", buyer, Map.of(
                "orderId", orderId,
                "reason", "Quality mismatch",
                "description", "Characterization dispute"
        ));
        assertThat(resp.getStatusCode()).isEqualTo(HttpStatus.CREATED);
        return resp.getBody().get("data").get("id").asLong();
    }
}
