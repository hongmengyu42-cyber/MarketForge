package com.marketforge.integration;

import com.fasterxml.jackson.databind.JsonNode;
import com.marketforge.entity.Listing;
import com.marketforge.entity.Order;
import com.marketforge.entity.User;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;

import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * Slice 1b-1 characterization tests documenting every "free order / free milestone" bypass found in Phase 1b.
 * Each test asserts CURRENT production behavior via HTTP on Testcontainers PostgreSQL and records
 * the future Phase 1b slice that removes the bypass.
 */
class FreeOrderBypassCharacterizationTest extends CharacterizationHttpTestSupport {

    @Test
    @DisplayName("BYPASS_01_FIXED: POST /api/v1/orders creates PENDING_PAYMENT with zero ledger capture until Stripe PaymentIntent confirms")
    void KNOWN_BUG_BYPASS_01_createOrderCreatesInProgressOrderWithoutStripePayment() {
        User buyer = createBuyer("bp1");
        User seller = createSeller("bp1");
        Listing listing = createActiveListing(seller, 15_000L, 5);
        Map<String, Long> before = snapshotAccountBalances();

        ResponseEntity<JsonNode> resp = postJson("/api/v1/orders", buyer, Map.of("listingId", listing.getId()));

        assertThat(resp.getStatusCode()).isEqualTo(HttpStatus.CREATED);
        long orderId = resp.getBody().get("data").get("id").asLong();

        Order unpaid = orderRepository.findById(orderId).orElseThrow();
        assertThat(unpaid.getStatus()).isEqualTo(Order.OrderStatus.PENDING_PAYMENT);
        assertThat(unpaid.getStripePaymentIntentId()).isNull();
        assertThat(unpaid.getPaymentExpiresAt()).isNotNull();
        assertThat(ledgerEntryRepository.findByOrderId(orderId)).isEmpty();
        assertLedgerDelta(before, snapshotAccountBalances(), Map.of(
                "1010_ESCROW_HOLDING", 0L,
                "2005_ESCROW_LIABILITY", 0L
        ));

        // Seller cannot deliver and buyer cannot confirm while PENDING_PAYMENT
        assertThat(postJson("/api/v1/orders/" + orderId + "/deliver", seller, Map.of("notes", "unpaid")).getStatusCode())
                .isEqualTo(HttpStatus.BAD_REQUEST);
        assertThat(postJson("/api/v1/orders/" + orderId + "/confirm", buyer, null).getStatusCode())
                .isEqualTo(HttpStatus.BAD_REQUEST);
        assertThat(getJson("/api/v1/wallet", seller).getBody().get("data").get("availableBalance").asLong())
                .isEqualTo(0L);

        // Once paid via verified Stripe PaymentIntent, order moves to IN_PROGRESS & captures once
        String piId = payForPendingOrder(buyer, orderId, 15_000L);
        Order paid = orderRepository.findById(orderId).orElseThrow();
        assertThat(paid.getStatus()).isEqualTo(Order.OrderStatus.IN_PROGRESS);
        assertThat(paid.getStripePaymentIntentId()).isEqualTo(piId);
        assertLedgerDelta(before, snapshotAccountBalances(), Map.of(
                "1010_ESCROW_HOLDING", 15_000L,
                "2005_ESCROW_LIABILITY", 15_000L
        ));

        assertThat(postJson("/api/v1/orders/" + orderId + "/deliver", seller, Map.of("notes", "done")).getStatusCode())
                .isEqualTo(HttpStatus.OK);
        assertThat(postJson("/api/v1/orders/" + orderId + "/confirm", buyer, null).getStatusCode())
                .isEqualTo(HttpStatus.OK);
        assertThat(getJson("/api/v1/wallet", seller).getBody().get("data").get("availableBalance").asLong())
                .isEqualTo(13_500L);
    }

    @Test
    @DisplayName("BYPASS_02_FIXED: POST /api/v1/jobs/proposals/{id}/hire creates PENDING_PAYMENT order until Stripe payment confirms")
    void KNOWN_BUG_BYPASS_02_hireFreelancerCreatesInProgressOrderWithoutStripePayment() {
        User buyer = createBuyer("bp2");
        User seller = createSeller("bp2");

        ResponseEntity<JsonNode> jobResp = postJson("/api/v1/jobs", buyer, Map.of(
                "title", "Build secure payment integration backend",
                "description", "Full Spring Boot escrow integration task with tests and documentation.",
                "budgetAmount", 25000
        ));
        assertThat(jobResp.getStatusCode()).isEqualTo(HttpStatus.CREATED);
        long jobId = jobResp.getBody().get("data").get("id").asLong();

        ResponseEntity<JsonNode> propResp = postJson("/api/v1/jobs/" + jobId + "/proposals", seller, Map.of(
                "bidAmount", 20000,
                "deliveryDays", 7,
                "coverLetter", "Experienced Java backend engineer ready to deliver this week."
        ));
        assertThat(propResp.getStatusCode()).isEqualTo(HttpStatus.CREATED);
        long proposalId = propResp.getBody().get("data").get("id").asLong();

        Map<String, Long> before = snapshotAccountBalances();
        ResponseEntity<JsonNode> hireResp = postJson("/api/v1/jobs/proposals/" + proposalId + "/hire", buyer, null);

        assertThat(hireResp.getStatusCode()).isEqualTo(HttpStatus.CREATED);
        long orderId = hireResp.getBody().get("data").get("id").asLong();
        Order order = orderRepository.findById(orderId).orElseThrow();
        assertThat(order.getStatus()).isEqualTo(Order.OrderStatus.PENDING_PAYMENT);
        assertThat(order.getAmountTotal()).isEqualTo(20_000L);
        assertThat(order.getStripePaymentIntentId()).isNull();
        assertThat(ledgerEntryRepository.findByOrderId(orderId)).isEmpty();
        assertLedgerDelta(before, snapshotAccountBalances(), Map.of("1010_ESCROW_HOLDING", 0L));

        // Second hire while PAYMENT_PENDING is rejected with 409 Conflict
        assertThat(postJson("/api/v1/jobs/proposals/" + proposalId + "/hire", buyer, null).getStatusCode())
                .isEqualTo(HttpStatus.CONFLICT);

        payForPendingOrder(buyer, orderId, 20_000L);
        Order paid = orderRepository.findById(orderId).orElseThrow();
        assertThat(paid.getStatus()).isEqualTo(Order.OrderStatus.IN_PROGRESS);
        assertLedgerDelta(before, snapshotAccountBalances(), Map.of(
                "1010_ESCROW_HOLDING", 20_000L,
                "2005_ESCROW_LIABILITY", 20_000L
        ));
    }

    @Test
    @DisplayName("BYPASS_03_FIXED: POST /api/v1/messaging/offers/{id}/accept creates PENDING_PAYMENT order until Stripe payment confirms")
    void KNOWN_BUG_BYPASS_03_acceptCustomOfferCreatesInProgressOrderWithoutPaymentOrLedger() {
        User buyer = createBuyer("bp3");
        User seller = createSeller("bp3");

        ResponseEntity<JsonNode> convResp = postJson("/api/v1/messaging/conversations", buyer, Map.of(
                "sellerId", seller.getId(),
                "body", "Hi, can you send a custom offer for a REST API?"
        ));
        assertThat(convResp.getStatusCode()).isEqualTo(HttpStatus.CREATED);
        long convId = convResp.getBody().get("data").get("id").asLong();

        ResponseEntity<JsonNode> offerResp = postJson("/api/v1/messaging/conversations/" + convId + "/offers", seller, Map.of(
                "title", "Custom REST API Package",
                "description", "Spring Boot REST API with tests",
                "priceAmount", 30000,
                "deliveryDays", 5
        ));
        assertThat(offerResp.getStatusCode()).isEqualTo(HttpStatus.CREATED);
        long offerId = offerResp.getBody().get("data").get("id").asLong();

        Map<String, Long> before = snapshotAccountBalances();
        ResponseEntity<JsonNode> acceptResp = postJson("/api/v1/messaging/offers/" + offerId + "/accept", buyer, null);

        assertThat(acceptResp.getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(acceptResp.getBody().get("data").get("status").asText()).isEqualTo("awaiting_payment");
        long orderId = acceptResp.getBody().get("data").get("orderId").asLong();

        Order order = orderRepository.findById(orderId).orElseThrow();
        assertThat(order.getStatus()).isEqualTo(Order.OrderStatus.PENDING_PAYMENT);
        assertThat(order.getAmountTotal()).isEqualTo(30_000L);
        assertThat(order.getStripePaymentIntentId()).isNull();
        assertThat(ledgerEntryRepository.findByOrderId(orderId)).isEmpty();
        assertLedgerDelta(before, snapshotAccountBalances(), Map.of("1010_ESCROW_HOLDING", 0L));

        payForPendingOrder(buyer, orderId, 30_000L);
        Order paid = orderRepository.findById(orderId).orElseThrow();
        assertThat(paid.getStatus()).isEqualTo(Order.OrderStatus.IN_PROGRESS);
        assertLedgerDelta(before, snapshotAccountBalances(), Map.of(
                "1010_ESCROW_HOLDING", 30_000L,
                "2005_ESCROW_LIABILITY", 30_000L
        ));
    }

    @Test
    @DisplayName("KNOWN_BUG_BYPASS_04: POST /api/v1/orders/{id}/milestones sets funded_in_escrow for free and approve credits seller wallet (Prod reachable)")
    void KNOWN_BUG_BYPASS_04_addMilestoneFundsInEscrowWithoutPaymentAndCreditsSellerOnApprove() {
        // Fixed in: Slice 1b-4 (milestone payment gate + state machine) & 1b-2 (DTO float truncation fix)
        // Reachable in production: YES (buyer or seller on OrderWorkspacePage.tsx or direct HTTP POST)
        User buyer = createBuyer("bp4");
        User seller = createSeller("bp4");
        Listing listing = createActiveListing(seller, 5_000L, 5); // $50 initial order

        long orderId = createFundedOrder(buyer, listing);
        stripeStub.clearRequests();

        Map<String, Long> beforeMs = snapshotAccountBalances();
        // Seller (or buyer) can create two arbitrary milestones directly funded_in_escrow with NO Stripe charge!
        ResponseEntity<JsonNode> msResp1 = postJson("/api/v1/orders/" + orderId + "/milestones", seller, Map.of(
                "title", "Free $500 Milestone 1",
                "amount", 50000
        ));
        assertThat(msResp1.getStatusCode()).isEqualTo(HttpStatus.OK);
        postJson("/api/v1/orders/" + orderId + "/milestones", seller, Map.of(
                "title", "Free $100 Milestone 2",
                "amount", 10000
        ));
        JsonNode msNode = msResp1.getBody().get("data").get("milestones").get(0);
        long milestoneId = msNode.get("id").asLong();
        assertThat(msNode.get("status").asText()).isEqualTo("funded_in_escrow");
        assertThat(msNode.get("amount").asLong()).isEqualTo(50_000L);
        // Zero Stripe calls & zero ledger escrow capture for the added $600!
        assertThat(stripeStub.getRequests()).isEmpty();
        assertLedgerDelta(beforeMs, snapshotAccountBalances(), Map.of("1010_ESCROW_HOLDING", 0L));

        // Buyer approves unfunded milestone #1 while #2 keeps order active -> Seller gains 45000 cents ($450.00) in wallet!
        ResponseEntity<JsonNode> approveResp = postJson(
                "/api/v1/orders/" + orderId + "/milestones/" + milestoneId + "/approve", buyer, null);
        assertThat(approveResp.getStatusCode()).isEqualTo(HttpStatus.OK);

        assertLedgerDelta(beforeMs, snapshotAccountBalances(), Map.of(
                "2005_ESCROW_LIABILITY", -50_000L,
                "2010_SELLER_PAYOUTS_PENDING", 45_000L,
                "4010_PLATFORM_REVENUE", 5_000L
        ));
        assertThat(getJson("/api/v1/wallet", seller).getBody().get("data").get("availableBalance").asLong())
                .isEqualTo(45_000L);
    }

    @Test
    @DisplayName("BYPASS_05_FIXED: POST /api/v1/payments/confirm rejects fabricated/unpaid paymentIntentId without creating an order or ledger capture")
    void KNOWN_BUG_BYPASS_05_confirmPaymentAcceptsArbitraryIntentIdAndDoubleCapturesListingOrder() {
        User buyer = createBuyer("bp5");
        User seller = createSeller("bp5");
        Listing listing = createActiveListing(seller, 12_000L, 4);
        Map<String, Long> before = snapshotAccountBalances();

        ResponseEntity<JsonNode> resp = postJson("/api/v1/payments/confirm", buyer, Map.of(
                "paymentIntentId", "pi_completely_fabricated_by_client",
                "listingId", listing.getId()
        ));

        assertThat(resp.getStatusCode()).isEqualTo(HttpStatus.BAD_REQUEST);
        assertThat(stripeStub.getRequests()).hasSize(1);
        assertThat(stripeStub.getRequests().get(0).method()).isEqualTo("GET");
        assertThat(stripeStub.getRequests().get(0).path()).isEqualTo("/v1/payment_intents/pi_completely_fabricated_by_client");
        assertLedgerDelta(before, snapshotAccountBalances(), Map.of(
                "1010_ESCROW_HOLDING", 0L,
                "2005_ESCROW_LIABILITY", 0L
        ));
    }

    @Test
    @DisplayName("BYPASS_06_FIXED: POST /api/v1/payments/create-intent fails closed with 502 on Stripe error (never mock pi_mf_test_)")
    void KNOWN_BUG_BYPASS_06_createPaymentIntentFallsBackToMockModeOnStripeFailure() {
        User buyer = createBuyer("bp6");
        User seller = createSeller("bp6");
        Listing listing = createActiveListing(seller, 10_000L, 3);

        stripeStub.failRequests(true);

        ResponseEntity<JsonNode> resp = postJson("/api/v1/payments/create-intent", buyer, Map.of(
                "listingId", listing.getId(),
                "amount", 10000
        ));

        assertThat(resp.getStatusCode()).isEqualTo(HttpStatus.BAD_GATEWAY);
        assertThat(resp.getBody().get("data").get("error").asText()).isEqualTo("PAYMENT_INTENT_FAILED");
        assertThat(stripeStub.getRequests()).hasSizeGreaterThanOrEqualTo(1);
    }

    @Test
    @DisplayName("BYPASS_07_FIXED: admin order actions require reason, follow OrderStateMachine, record ADMIN:{id} actor, and mark PENDING_STRIPE_REFUND")
    void KNOWN_BUG_BYPASS_07_adminOrderCompleteForcesPendingPaymentToReleasedWithoutLedgerOrPayment() {
        User buyer = createBuyer("bp7");
        User seller = createSeller("bp7");
        User admin = createAdmin("bp7");
        Listing listing = createActiveListing(seller, 10_000L, 3);

        Order unpaidOrder = orderRepository.saveAndFlush(Order.builder()
                .orderNumber("ORD-ADMIN-BYP-" + System.nanoTime())
                .buyer(buyer)
                .seller(seller)
                .listing(listing)
                .amountTotal(10_000L)
                .platformFeeAmount(1_000L)
                .sellerPayoutAmount(9_000L)
                .currency("usd")
                .status(Order.OrderStatus.PENDING_PAYMENT)
                .build());

        Map<String, Long> before = snapshotAccountBalances();
        // Missing reason -> 400
        assertThat(postJson("/api/v1/admin/orders/" + unpaidOrder.getId() + "/action", admin, Map.of(
                "action", "complete"
        )).getStatusCode()).isEqualTo(HttpStatus.BAD_REQUEST);

        // Attempting complete on PENDING_PAYMENT -> 400 INVALID_STATE (bypass blocked)
        ResponseEntity<JsonNode> resp = postJson("/api/v1/admin/orders/" + unpaidOrder.getId() + "/action", admin, Map.of(
                "action", "complete",
                "reason", "Manual completion attempt"
        ));
        assertThat(resp.getStatusCode()).isEqualTo(HttpStatus.BAD_REQUEST);
        Order stillPending = orderRepository.findById(unpaidOrder.getId()).orElseThrow();
        assertThat(stillPending.getStatus()).isEqualTo(Order.OrderStatus.PENDING_PAYMENT);
        assertThat(ledgerEntryRepository.findByOrderId(unpaidOrder.getId())).isEmpty();
        assertLedgerDelta(before, snapshotAccountBalances(), Map.of("1010_ESCROW_HOLDING", 0L));
        assertThat(getJson("/api/v1/wallet", seller).getBody().get("data").get("availableBalance").asLong())
                .isEqualTo(0L);

        // Valid admin force_refund on funded IN_PROGRESS order marks PENDING_STRIPE_REFUND & records ADMIN:{id}
        long fundedOrderId = createFundedOrder(buyer, listing);
        ResponseEntity<JsonNode> refundResp = postJson("/api/v1/admin/orders/" + fundedOrderId + "/action", admin, Map.of(
                "action", "force_refund",
                "reason", "Seller unresponsive"
        ));
        assertThat(refundResp.getStatusCode()).isEqualTo(HttpStatus.OK);
        Order refunded = orderRepository.findById(fundedOrderId).orElseThrow();
        assertThat(refunded.getStatus()).isEqualTo(Order.OrderStatus.REFUNDED);
        assertThat(refunded.getRefundStatus()).isEqualTo(Order.RefundStatus.PENDING_STRIPE_REFUND);
        assertThat(transitionRepository.findByOrderIdOrderByCreatedAtAsc(fundedOrderId))
                .anySatisfy(t -> assertThat(t.getActor()).isEqualTo("ADMIN:" + admin.getId()));
    }
}
