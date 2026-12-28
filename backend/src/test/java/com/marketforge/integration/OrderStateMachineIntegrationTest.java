package com.marketforge.integration;

import com.fasterxml.jackson.databind.JsonNode;
import com.marketforge.entity.*;
import com.marketforge.repository.*;
import com.marketforge.service.OrderSchedulerService;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.orm.ObjectOptimisticLockingFailureException;
import org.springframework.test.context.TestPropertySource;

import javax.sql.DataSource;
import java.sql.Connection;
import java.sql.PreparedStatement;
import java.sql.ResultSet;
import java.time.LocalDateTime;
import java.util.List;
import java.util.Map;
import java.util.concurrent.*;
import java.util.concurrent.atomic.AtomicBoolean;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

/**
 * Slice 1b-4 comprehensive integration tests on Testcontainers PostgreSQL:
 * - Milestone cumulative fee delta (333/333/334) and unallocated remainder release
 * - Required Stripe order_id metadata + unique stripe_payment_intent_id enforcement
 * - External Stripe retrieve() does not hold Order DB row lock
 * - PostgreSQL lock_timeout and @Version conflicts map to HTTP 409 (never 500)
 * - 20-iteration CountDownLatch concurrency races (approve vs revision, approve vs auto-release, parallel offer accept)
 * - PENDING_PAYMENT expiry releasing CustomOffer & JobPost/JobProposal locks
 * - Universal ledger invariants verified after every test
 */
@TestPropertySource(properties = {
        "marketforge.features.milestones-enabled=true",
        "marketforge.features.custom-split-disputes-enabled=true"
})
class OrderStateMachineIntegrationTest extends CharacterizationHttpTestSupport {

    @Autowired
    private OrderSchedulerService orderSchedulerService;

    @Autowired
    private DataSource dataSource;

    @Autowired
    private com.marketforge.exception.GlobalExceptionHandler exceptionHandler;

    @Autowired
    private CustomOfferRepository customOfferRepository;

    @Autowired
    private JobPostRepository jobPostRepository;

    @Autowired
    private JobProposalRepository jobProposalRepository;

    @AfterEach
    void verifyLedgerInvariants() {
        assertLedgerInvariants();
    }

    @Test
    @DisplayName("Option A milestones: 333/333/334 cumulative fees equal whole-order fee and unallocated remainder releases at final confirm")
    void milestoneCumulativeFeesAndUnallocatedRemainderRelease() {
        User buyer = createBuyer("ms");
        User seller = createSeller("ms");
        Listing listing = createActiveListing(seller, 1_000L, 5); // 1000 cents -> whole order fee=100, seller=900

        // Order A: Full 333 / 333 / 334 milestone allocation
        long orderA = createFundedOrder(buyer, listing);
        long ms1 = postJson("/api/v1/orders/" + orderA + "/milestones", buyer, Map.of("title", "M1", "amount", 333))
                .getBody().get("data").get("milestones").get(0).get("id").asLong();
        long ms2 = postJson("/api/v1/orders/" + orderA + "/milestones", buyer, Map.of("title", "M2", "amount", 333))
                .getBody().get("data").get("milestones").get(1).get("id").asLong();
        long ms3 = postJson("/api/v1/orders/" + orderA + "/milestones", buyer, Map.of("title", "M3", "amount", 334))
                .getBody().get("data").get("milestones").get(2).get("id").asLong();

        for (long msId : List.of(ms1, ms2, ms3)) {
            assertThat(postJson("/api/v1/orders/" + orderA + "/milestones/" + msId + "/deliver", seller,
                    Map.of("notes", "Deliver milestone " + msId)).getStatusCode()).isEqualTo(HttpStatus.OK);
            assertThat(postJson("/api/v1/orders/" + orderA + "/milestones/" + msId + "/approve", buyer, null)
                    .getStatusCode()).isEqualTo(HttpStatus.OK);
        }

        List<OrderMilestone> savedMilestones = milestoneRepository.findByOrderIdOrderByMilestoneIndexAsc(orderA);
        assertThat(savedMilestones).extracting(OrderMilestone::getPlatformFeeAmount).containsExactly(33L, 34L, 33L);
        assertThat(savedMilestones).extracting(OrderMilestone::getSellerPayoutAmount).containsExactly(300L, 299L, 301L);
        assertThat(orderRepository.findById(orderA).orElseThrow().getStatus()).isEqualTo(Order.OrderStatus.RELEASED);
        assertThat(getJson("/api/v1/wallet", seller).getBody().get("data").get("availableBalance").asLong())
                .isEqualTo(900L);

        // Order B: Partial allocation 333 + 333 = 666 leaves 334 unallocated remainder -> does NOT prematurely release
        long orderB = createFundedOrder(buyer, listing);
        long b1 = postJson("/api/v1/orders/" + orderB + "/milestones", buyer, Map.of("title", "B1", "amount", 333))
                .getBody().get("data").get("milestones").get(0).get("id").asLong();
        long b2 = postJson("/api/v1/orders/" + orderB + "/milestones", buyer, Map.of("title", "B2", "amount", 333))
                .getBody().get("data").get("milestones").get(1).get("id").asLong();

        for (long msId : List.of(b1, b2)) {
            assertThat(postJson("/api/v1/orders/" + orderB + "/milestones/" + msId + "/deliver", seller,
                    Map.of("notes", "Deliver " + msId)).getStatusCode()).isEqualTo(HttpStatus.OK);
            assertThat(postJson("/api/v1/orders/" + orderB + "/milestones/" + msId + "/approve", buyer, null)
                    .getStatusCode()).isEqualTo(HttpStatus.OK);
        }

        Order afterPartialMilestones = orderRepository.findById(orderB).orElseThrow();
        assertThat(afterPartialMilestones.getStatus()).isEqualTo(Order.OrderStatus.IN_PROGRESS);
        assertThat(afterPartialMilestones.getReleasedMilestoneAmount()).isEqualTo(666L);

        // Deliver and confirm full order -> releases unallocated 334 cents (33 fee, 301 seller)
        assertThat(postJson("/api/v1/orders/" + orderB + "/deliver", seller, Map.of("notes", "Final remainder"))
                .getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(postJson("/api/v1/orders/" + orderB + "/confirm", buyer, null).getStatusCode())
                .isEqualTo(HttpStatus.OK);
        assertThat(orderRepository.findById(orderB).orElseThrow().getStatus()).isEqualTo(Order.OrderStatus.RELEASED);
        assertThat(getJson("/api/v1/wallet", seller).getBody().get("data").get("availableBalance").asLong())
                .isEqualTo(1_800L);
    }

    @Test
    @DisplayName("confirmPayment requires Stripe order_id metadata and enforces UNIQUE stripe_payment_intent_id")
    void confirmPaymentRequiresOrderIdMetadataAndUniqueIntent() {
        User buyer = createBuyer("pi");
        User seller = createSeller("pi");
        Listing listing = createActiveListing(seller, 5_000L, 4);

        long order1 = postJson("/api/v1/orders", buyer, Map.of("listingId", listing.getId()))
                .getBody().get("data").get("id").asLong();
        long order2 = postJson("/api/v1/orders", buyer, Map.of("listingId", listing.getId()))
                .getBody().get("data").get("id").asLong();

        // 1. Missing order_id metadata -> 400
        stripeStub.registerIntent("pi_no_order_meta", 5_000L, "usd", "succeeded", null, listing.getId());
        assertThat(postJson("/api/v1/payments/confirm", buyer, Map.of(
                "paymentIntentId", "pi_no_order_meta",
                "orderId", order1
        )).getStatusCode()).isEqualTo(HttpStatus.BAD_REQUEST);

        // 2. Non-succeeded status -> 400
        stripeStub.registerIntent("pi_unpaid_intent", 5_000L, "usd", "requires_payment_method", order1, listing.getId());
        assertThat(postJson("/api/v1/payments/confirm", buyer, Map.of(
                "paymentIntentId", "pi_unpaid_intent",
                "orderId", order1
        )).getStatusCode()).isEqualTo(HttpStatus.BAD_REQUEST);

        // 3. Valid PaymentIntent funds order1
        String pi1 = payForPendingOrder(buyer, order1, 5_000L);
        assertThat(orderRepository.findById(order1).orElseThrow().getStatus()).isEqualTo(Order.OrderStatus.IN_PROGRESS);

        // 4. Attempting to reuse pi1 (even if another PI metadata pointed to order2) is rejected
        stripeStub.registerIntent(pi1, 5_000L, "usd", "succeeded", order2, listing.getId());
        ResponseEntity<JsonNode> reuseResp = postJson("/api/v1/payments/confirm", buyer, Map.of(
                "paymentIntentId", pi1,
                "orderId", order2
        ));
        assertThat(reuseResp.getStatusCode()).isEqualTo(HttpStatus.CONFLICT);
        assertThat(orderRepository.findById(order2).orElseThrow().getStatus()).isEqualTo(Order.OrderStatus.PENDING_PAYMENT);

        // 5. DB UNIQUE constraint prevents two rows from sharing stripe_payment_intent_id
        assertThatThrownBy(() -> jdbcTemplate.update(
                "UPDATE orders SET stripe_payment_intent_id = ? WHERE id = ?", pi1, order2))
                .isInstanceOf(DataIntegrityViolationException.class);
    }

    @Test
    @DisplayName("Stripe PaymentIntent.retrieve() does not hold Order DB row lock during external HTTP I/O")
    void stripeRetrieveDoesNotHoldOrderRowLock() {
        User buyer = createBuyer("nolock");
        User seller = createSeller("nolock");
        Listing listing = createActiveListing(seller, 5_000L, 4);

        long orderId = postJson("/api/v1/orders", buyer, Map.of("listingId", listing.getId()))
                .getBody().get("data").get("id").asLong();
        String piId = postJson("/api/v1/payments/create-intent", buyer, Map.of(
                "orderId", orderId,
                "amount", 5000,
                "currency", "usd"
        )).getBody().get("data").get("paymentIntentId").asText();

        AtomicBoolean lockedDuringRetrieve = new AtomicBoolean(true);
        stripeStub.setBeforeRetrieveHook(() -> {
            try (Connection conn = dataSource.getConnection()) {
                conn.setAutoCommit(false);
                try (PreparedStatement ps = conn.prepareStatement(
                        "SELECT id FROM orders WHERE id = ? FOR UPDATE NOWAIT")) {
                    ps.setLong(1, orderId);
                    try (ResultSet rs = ps.executeQuery()) {
                        lockedDuringRetrieve.set(!rs.next());
                    }
                }
                conn.rollback();
            } catch (Exception e) {
                lockedDuringRetrieve.set(true);
            }
        });

        ResponseEntity<JsonNode> confirmResp = postJson("/api/v1/payments/confirm", buyer, Map.of(
                "paymentIntentId", piId,
                "orderId", orderId
        ));
        assertThat(confirmResp.getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(lockedDuringRetrieve.get())
                .as("Order row lock must NOT be held while calling Stripe retrieve()")
                .isFalse();
    }

    @Test
    @DisplayName("PostgreSQL lock_timeout and @Version conflicts map to HTTP 409 Conflict (never 500)")
    void lockTimeoutAndVersionConflictReturn409() throws Exception {
        User buyer = createBuyer("lock409");
        User seller = createSeller("lock409");
        Listing listing = createActiveListing(seller, 6_000L, 3);
        long orderId = createFundedOrder(buyer, listing);

        CountDownLatch holderLocked = new CountDownLatch(1);
        CountDownLatch releaseHolder = new CountDownLatch(1);
        ExecutorService executor = Executors.newSingleThreadExecutor();
        Future<?> holderFuture = executor.submit(() -> {
            try (Connection conn = dataSource.getConnection()) {
                conn.setAutoCommit(false);
                try (PreparedStatement ps = conn.prepareStatement("SELECT id FROM orders WHERE id = ? FOR UPDATE")) {
                    ps.setLong(1, orderId);
                    ps.executeQuery();
                }
                holderLocked.countDown();
                releaseHolder.await(15, TimeUnit.SECONDS);
                conn.rollback();
            } catch (Exception e) {
                throw new RuntimeException(e);
            }
        });

        assertThat(holderLocked.await(5, TimeUnit.SECONDS)).isTrue();
        try {
            ResponseEntity<JsonNode> lockedResp = postJson("/api/v1/orders/" + orderId + "/deliver", seller,
                    Map.of("notes", "Contended delivery"));
            assertThat(lockedResp.getStatusCode()).isEqualTo(HttpStatus.CONFLICT);
        } finally {
            releaseHolder.countDown();
            holderFuture.get(10, TimeUnit.SECONDS);
            executor.shutdownNow();
        }

        // @Version optimistic lock exception maps to HTTP 409 Conflict
        var conflictResp = exceptionHandler.handleConcurrencyLockFailure(
                new ObjectOptimisticLockingFailureException(Order.class, orderId));
        assertThat(conflictResp.getStatusCode()).isEqualTo(HttpStatus.CONFLICT);
    }

    @Test
    @DisplayName("20-iteration CountDownLatch race: concurrent confirm vs requestRevision allows exactly one winner")
    void concurrentConfirmVsRevision20Iterations() throws Exception {
        User buyer = createBuyer("rrev");
        User seller = createSeller("rrev");
        Listing listing = createActiveListing(seller, 10_000L, 3);

        ExecutorService pool = Executors.newFixedThreadPool(2);
        long expectedTotalReleased = 0L;
        try {
            for (int i = 0; i < 20; i++) {
                final int iter = i;
                long orderId = createFundedOrder(buyer, listing);
                assertThat(postJson("/api/v1/orders/" + orderId + "/deliver", seller, Map.of("notes", "Run " + iter))
                        .getStatusCode()).isEqualTo(HttpStatus.OK);

                CountDownLatch ready = new CountDownLatch(2);
                CountDownLatch start = new CountDownLatch(1);
                Future<ResponseEntity<JsonNode>> confirmFuture = pool.submit(() -> {
                    ready.countDown();
                    start.await(5, TimeUnit.SECONDS);
                    return postJson("/api/v1/orders/" + orderId + "/confirm", buyer, null);
                });
                Future<ResponseEntity<JsonNode>> revFuture = pool.submit(() -> {
                    ready.countDown();
                    start.await(5, TimeUnit.SECONDS);
                    return postJson("/api/v1/orders/" + orderId + "/revision", buyer, Map.of("notes", "Fix " + iter));
                });

                assertThat(ready.await(5, TimeUnit.SECONDS)).isTrue();
                start.countDown();

                ResponseEntity<JsonNode> r1 = confirmFuture.get(15, TimeUnit.SECONDS);
                ResponseEntity<JsonNode> r2 = revFuture.get(15, TimeUnit.SECONDS);

                int okCount = (r1.getStatusCode() == HttpStatus.OK ? 1 : 0) + (r2.getStatusCode() == HttpStatus.OK ? 1 : 0);
                assertThat(okCount).as("Iteration %d must have exactly 1 winner", i).isEqualTo(1);
                assertThat(r1.getStatusCode().is5xxServerError()).isFalse();
                assertThat(r2.getStatusCode().is5xxServerError()).isFalse();

                Order.OrderStatus finalStatus = orderRepository.findById(orderId).orElseThrow().getStatus();
                if (finalStatus == Order.OrderStatus.RELEASED) {
                    expectedTotalReleased += 9_000L;
                } else {
                    assertThat(finalStatus).isEqualTo(Order.OrderStatus.REVISION_REQUESTED);
                }
            }
        } finally {
            pool.shutdownNow();
        }

        assertThat(getJson("/api/v1/wallet", seller).getBody().get("data").get("availableBalance").asLong())
                .isEqualTo(expectedTotalReleased);
    }

    @Test
    @DisplayName("20-iteration CountDownLatch race: concurrent confirm vs scheduler autoRelease credits seller once per order")
    void concurrentConfirmVsAutoRelease20Iterations() throws Exception {
        User buyer = createBuyer("rsched");
        User seller = createSeller("rsched");
        Listing listing = createActiveListing(seller, 10_000L, 3);

        ExecutorService pool = Executors.newFixedThreadPool(2);
        try {
            for (int i = 0; i < 20; i++) {
                long orderId = createFundedOrder(buyer, listing);
                assertThat(postJson("/api/v1/orders/" + orderId + "/deliver", seller, Map.of("notes", "Run " + i))
                        .getStatusCode()).isEqualTo(HttpStatus.OK);
                jdbcTemplate.update("UPDATE orders SET auto_release_at = NOW() - INTERVAL '1 hour' WHERE id = ?", orderId);

                CountDownLatch ready = new CountDownLatch(2);
                CountDownLatch start = new CountDownLatch(1);
                Future<ResponseEntity<JsonNode>> confirmFuture = pool.submit(() -> {
                    ready.countDown();
                    start.await(5, TimeUnit.SECONDS);
                    return postJson("/api/v1/orders/" + orderId + "/confirm", buyer, null);
                });
                Future<Void> schedFuture = pool.submit(() -> {
                    ready.countDown();
                    start.await(5, TimeUnit.SECONDS);
                    orderSchedulerService.autoReleaseExpiredDeliveries();
                    return null;
                });

                assertThat(ready.await(5, TimeUnit.SECONDS)).isTrue();
                start.countDown();

                ResponseEntity<JsonNode> confirmResp = confirmFuture.get(15, TimeUnit.SECONDS);
                schedFuture.get(15, TimeUnit.SECONDS);
                assertThat(confirmResp.getStatusCode().is5xxServerError()).isFalse();

                Order settled = orderRepository.findById(orderId).orElseThrow();
                assertThat(settled.getStatus()).isEqualTo(Order.OrderStatus.RELEASED);
                assertThat(settled.getAutoReleaseAt()).isNull();
            }
        } finally {
            pool.shutdownNow();
        }

        assertThat(getJson("/api/v1/wallet", seller).getBody().get("data").get("availableBalance").asLong())
                .isEqualTo(20L * 9_000L);
    }

    @Test
    @DisplayName("20-iteration CountDownLatch race: parallel accepts of one CustomOffer produce exactly one Order")
    void parallelAcceptCustomOffer20IterationsProducesOneOrderEach() throws Exception {
        User buyer = createBuyer("roffer");
        User seller = createSeller("roffer");
        long convId = postJson("/api/v1/messaging/conversations", buyer, Map.of(
                "sellerId", seller.getId(),
                "body", "Parallel accept race check"
        )).getBody().get("data").get("id").asLong();

        ExecutorService pool = Executors.newFixedThreadPool(2);
        try {
            for (int i = 0; i < 20; i++) {
                long offerId = postJson("/api/v1/messaging/conversations/" + convId + "/offers", seller, Map.of(
                        "title", "Race Offer " + i,
                        "description", "Single offer concurrency check",
                        "priceAmount", 12000,
                        "deliveryDays", 3
                )).getBody().get("data").get("id").asLong();

                CountDownLatch ready = new CountDownLatch(2);
                CountDownLatch start = new CountDownLatch(1);
                Future<ResponseEntity<JsonNode>> a1 = pool.submit(() -> {
                    ready.countDown();
                    start.await(5, TimeUnit.SECONDS);
                    return postJson("/api/v1/messaging/offers/" + offerId + "/accept", buyer, null);
                });
                Future<ResponseEntity<JsonNode>> a2 = pool.submit(() -> {
                    ready.countDown();
                    start.await(5, TimeUnit.SECONDS);
                    return postJson("/api/v1/messaging/offers/" + offerId + "/accept", buyer, null);
                });

                assertThat(ready.await(5, TimeUnit.SECONDS)).isTrue();
                start.countDown();

                ResponseEntity<JsonNode> r1 = a1.get(15, TimeUnit.SECONDS);
                ResponseEntity<JsonNode> r2 = a2.get(15, TimeUnit.SECONDS);

                int okCount = (r1.getStatusCode() == HttpStatus.OK ? 1 : 0) + (r2.getStatusCode() == HttpStatus.OK ? 1 : 0);
                int conflictCount = (r1.getStatusCode() == HttpStatus.CONFLICT ? 1 : 0)
                        + (r2.getStatusCode() == HttpStatus.CONFLICT ? 1 : 0);
                assertThat(okCount).as("Iteration %d offer accept winner count", i).isEqualTo(1);
                assertThat(conflictCount).as("Iteration %d offer accept conflict count", i).isEqualTo(1);

                CustomOffer lockedOffer = customOfferRepository.findById(offerId).orElseThrow();
                assertThat(lockedOffer.getOrder()).isNotNull();
                Integer orderCount = jdbcTemplate.queryForObject(
                        "SELECT COUNT(*) FROM orders WHERE id = ?", Integer.class, lockedOffer.getOrder().getId());
                assertThat(orderCount).isEqualTo(1);
            }
        } finally {
            pool.shutdownNow();
        }
    }

    @Test
    @DisplayName("PENDING_PAYMENT expiry auto-cancels overdue unpaid orders and releases CustomOffer & JobPost/JobProposal locks")
    void pendingPaymentExpiryReleasesCustomOfferAndJobProposalLocks() {
        User buyer = createBuyer("exp");
        User seller = createSeller("exp");

        // 1. Custom offer accepted -> PENDING_PAYMENT order1 + offer awaiting_payment
        long convId = postJson("/api/v1/messaging/conversations", buyer, Map.of(
                "sellerId", seller.getId(),
                "body", "Expiry test offer"
        )).getBody().get("data").get("id").asLong();
        long offerId = postJson("/api/v1/messaging/conversations/" + convId + "/offers", seller, Map.of(
                "title", "Expirable Offer",
                "description", "Testing lock release",
                "priceAmount", 15000,
                "deliveryDays", 4
        )).getBody().get("data").get("id").asLong();
        long offerOrderId = postJson("/api/v1/messaging/offers/" + offerId + "/accept", buyer, null)
                .getBody().get("data").get("orderId").asLong();

        // 2. Job proposal hired -> PENDING_PAYMENT order2 + job/proposal PAYMENT_PENDING
        long jobId = postJson("/api/v1/jobs", buyer, Map.of(
                "title", "Expirable Job Contract",
                "description", "Testing job and proposal lock release on payment expiry.",
                "budgetAmount", 20000
        )).getBody().get("data").get("id").asLong();
        long proposalId = postJson("/api/v1/jobs/" + jobId + "/proposals", seller, Map.of(
                "bidAmount", 18000,
                "deliveryDays", 5,
                "coverLetter", "Experienced Java engineer ready to deliver this contract on time."
        )).getBody().get("data").get("id").asLong();
        long jobOrderId = postJson("/api/v1/jobs/proposals/" + proposalId + "/hire", buyer, null)
                .getBody().get("data").get("id").asLong();

        // Age both orders past 24h payment expiry window
        jdbcTemplate.update(
                "UPDATE orders SET payment_expires_at = NOW() - INTERVAL '25 hours' WHERE id IN (?, ?)",
                offerOrderId, jobOrderId);

        int expiredCount = orderSchedulerService.expirePendingPaymentOrders(LocalDateTime.now());
        assertThat(expiredCount).isGreaterThanOrEqualTo(2);

        Order cancelledOfferOrder = orderRepository.findById(offerOrderId).orElseThrow();
        Order cancelledJobOrder = orderRepository.findById(jobOrderId).orElseThrow();
        assertThat(cancelledOfferOrder.getStatus()).isEqualTo(Order.OrderStatus.CANCELLED);
        assertThat(cancelledOfferOrder.getRefundStatus()).isEqualTo(Order.RefundStatus.NONE);
        assertThat(cancelledJobOrder.getStatus()).isEqualTo(Order.OrderStatus.CANCELLED);
        assertThat(transitionRepository.findByOrderIdOrderByCreatedAtAsc(offerOrderId))
                .anySatisfy(t -> {
                    assertThat(t.getToStatus()).isEqualTo("cancelled");
                    assertThat(t.getActor()).isEqualTo("SYSTEM");
                });

        // Offer lock released -> buyer can accept & pay cleanly now
        CustomOffer releasedOffer = customOfferRepository.findById(offerId).orElseThrow();
        assertThat(releasedOffer.getStatus()).isEqualTo("pending");
        assertThat(releasedOffer.getOrder()).isNull();
        ResponseEntity<JsonNode> reAccept = postJson("/api/v1/messaging/offers/" + offerId + "/accept", buyer, null);
        assertThat(reAccept.getStatusCode()).isEqualTo(HttpStatus.OK);
        long newOfferOrderId = reAccept.getBody().get("data").get("orderId").asLong();
        assertThat(newOfferOrderId).isNotEqualTo(offerOrderId);

        // Job & proposal lock released -> client can hire & pay cleanly now
        JobPost releasedJob = jobPostRepository.findById(jobId).orElseThrow();
        JobProposal releasedProposal = jobProposalRepository.findById(proposalId).orElseThrow();
        assertThat(releasedJob.getStatus()).isEqualTo("OPEN");
        assertThat(releasedJob.getOrder()).isNull();
        assertThat(releasedProposal.getStatus()).isEqualTo("SUBMITTED");
        ResponseEntity<JsonNode> reHire = postJson("/api/v1/jobs/proposals/" + proposalId + "/hire", buyer, null);
        assertThat(reHire.getStatusCode()).isEqualTo(HttpStatus.CREATED);
        assertThat(reHire.getBody().get("data").get("id").asLong()).isNotEqualTo(jobOrderId);
    }
}
