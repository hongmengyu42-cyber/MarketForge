package com.marketforge.integration;

import com.marketforge.entity.*;
import com.marketforge.repository.ReviewRepository;
import com.marketforge.repository.UserNotificationRepository;
import com.marketforge.service.OrderSchedulerService;
import com.marketforge.service.ReviewService;
import io.micrometer.core.instrument.Counter;
import io.micrometer.core.instrument.MeterRegistry;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.test.context.TestPropertySource;

import javax.sql.DataSource;
import java.sql.Connection;
import java.sql.PreparedStatement;
import java.time.LocalDateTime;
import java.util.List;
import java.util.Map;
import java.util.concurrent.*;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * Slice 1b-5 tests written BEFORE scheduler hardening fix:
 * - Per-order REQUIRES_NEW transaction isolation (one failed order must NOT roll back healthy siblings)
 * - Configurable bounded batch size per sweep
 * - PostgreSQL FOR UPDATE SKIP LOCKED multi-instance concurrency without lock timeouts or duplicates
 * - 24h auto-release warning deduplication (auto_release_warning_sent_at)
 * - Review auto-reveal concurrency safety
 * - Failure Micrometer metrics increment on failed order processing
 */
@TestPropertySource(properties = {
        "marketforge.scheduler.batch-size=3",
        "marketforge.features.blind-review-auto-reveal-enabled=true"
})
class OrderSchedulerHardeningIntegrationTest extends CharacterizationHttpTestSupport {

    @Autowired
    private OrderSchedulerService orderSchedulerService;

    @Autowired
    private ReviewService reviewService;

    @Autowired
    private UserNotificationRepository notificationRepository;

    @Autowired
    private ReviewRepository reviewRepository;

    @Autowired
    private DataSource dataSource;

    @Autowired(required = false)
    private MeterRegistry meterRegistry;

    @AfterEach
    void verifyLedgerInvariants() {
        assertLedgerInvariants();
    }

    @Test
    @DisplayName("Per-order TX isolation: one corrupted order fails and increments metric without rolling back healthy siblings")
    void oneFailedOrderDoesNotRollBackHealthyOrdersAndRecordsMetric() {
        User buyer = createBuyer("schediso");
        User seller = createSeller("schediso");
        Listing listing = createActiveListing(seller, 10_000L, 3);

        long healthy1 = createAndDeliverExpiredOrder(buyer, seller, listing);
        long poisonOrder = createAndDeliverExpiredOrder(buyer, seller, listing);
        long healthy2 = createAndDeliverExpiredOrder(buyer, seller, listing);

        // Corrupt seller_payout_amount on order #2 so LedgerService throws LEDGER_UNBALANCED (seller + fee != total)
        jdbcTemplate.update("UPDATE orders SET seller_payout_amount = 0 WHERE id = ?", poisonOrder);

        double failuresBefore = getCounterValue("marketforge.scheduler.failures", "auto_release");

        orderSchedulerService.autoReleaseExpiredDeliveries();

        assertThat(orderRepository.findById(healthy1).orElseThrow().getStatus())
                .as("Healthy order #1 before failed order must remain committed as RELEASED")
                .isEqualTo(Order.OrderStatus.RELEASED);
        assertThat(orderRepository.findById(healthy2).orElseThrow().getStatus())
                .as("Healthy order #3 after failed order must commit cleanly")
                .isEqualTo(Order.OrderStatus.RELEASED);
        assertThat(orderRepository.findById(poisonOrder).orElseThrow().getStatus())
                .as("Failing order #2 stays DELIVERED")
                .isEqualTo(Order.OrderStatus.DELIVERED);

        assertThat(getJson("/api/v1/wallet", seller).getBody().get("data").get("availableBalance").asLong())
                .isEqualTo(18_000L);

        double failuresAfter = getCounterValue("marketforge.scheduler.failures", "auto_release");
        assertThat(failuresAfter - failuresBefore)
                .as("Scheduler failure metric must increment once for the failed order")
                .isEqualTo(1.0);
    }

    @Test
    @DisplayName("Configurable batch size caps orders released per auto-release sweep")
    void autoReleaseRespectsConfiguredBatchSize() {
        User buyer = createBuyer("schedbatch");
        User seller = createSeller("schedbatch");
        Listing listing = createActiveListing(seller, 10_000L, 2);

        List<Long> ids = List.of(
                createAndDeliverExpiredOrder(buyer, seller, listing),
                createAndDeliverExpiredOrder(buyer, seller, listing),
                createAndDeliverExpiredOrder(buyer, seller, listing),
                createAndDeliverExpiredOrder(buyer, seller, listing),
                createAndDeliverExpiredOrder(buyer, seller, listing)
        );

        // Batch size = 3 -> Sweep 1 releases exactly 3, leaving 2 DELIVERED
        orderSchedulerService.autoReleaseExpiredDeliveries();
        long releasedAfterSweep1 = ids.stream()
                .filter(id -> orderRepository.findById(id).orElseThrow().getStatus() == Order.OrderStatus.RELEASED)
                .count();
        assertThat(releasedAfterSweep1).isEqualTo(3L);

        // Sweep 2 releases remaining 2
        orderSchedulerService.autoReleaseExpiredDeliveries();
        long releasedAfterSweep2 = ids.stream()
                .filter(id -> orderRepository.findById(id).orElseThrow().getStatus() == Order.OrderStatus.RELEASED)
                .count();
        assertThat(releasedAfterSweep2).isEqualTo(5L);
    }

    @Test
    @DisplayName("SKIP LOCKED: concurrent workers claim disjoint overdue DELIVERED & PENDING_PAYMENT orders and skip locked rows without blocking")
    void concurrentWorkersSkipLockedRowsAndAvoidDuplicates() throws Exception {
        User buyer = createBuyer("schedskip");
        User seller = createSeller("schedskip");
        Listing listing = createActiveListing(seller, 10_000L, 2);

        long lockedOrderId = createAndDeliverExpiredOrder(buyer, seller, listing);
        long freeOrderId = createAndDeliverExpiredOrder(buyer, seller, listing);

        // Hold an uncommitted FOR UPDATE lock on lockedOrderId; SKIP LOCKED must release freeOrderId without waiting or failing!
        CountDownLatch holderLocked = new CountDownLatch(1);
        CountDownLatch releaseHolder = new CountDownLatch(1);
        ExecutorService holderExec = Executors.newSingleThreadExecutor();
        Future<?> holder = holderExec.submit(() -> {
            try (Connection conn = dataSource.getConnection()) {
                conn.setAutoCommit(false);
                try (PreparedStatement ps = conn.prepareStatement("SELECT id FROM orders WHERE id = ? FOR UPDATE")) {
                    ps.setLong(1, lockedOrderId);
                    ps.executeQuery();
                }
                holderLocked.countDown();
                releaseHolder.await(15, TimeUnit.SECONDS);
                conn.rollback();
            } catch (Exception e) {
                throw new RuntimeException(e);
            }
        });

        double failuresBefore = getCounterValue("marketforge.scheduler.failures", "auto_release");
        assertThat(holderLocked.await(5, TimeUnit.SECONDS)).isTrue();
        try {
            orderSchedulerService.autoReleaseExpiredDeliveries();
            assertThat(orderRepository.findById(freeOrderId).orElseThrow().getStatus())
                    .isEqualTo(Order.OrderStatus.RELEASED);
            assertThat(orderRepository.findById(lockedOrderId).orElseThrow().getStatus())
                    .isEqualTo(Order.OrderStatus.DELIVERED);
        } finally {
            releaseHolder.countDown();
            holder.get(10, TimeUnit.SECONDS);
            holderExec.shutdownNow();
        }
        assertThat(getCounterValue("marketforge.scheduler.failures", "auto_release") - failuresBefore)
                .as("Skipping an already-locked row must NOT fail with lock timeout")
                .isEqualTo(0.0);

        // Now unlock & seed 5 more overdue delivered orders (6 total with lockedOrderId) + 4 overdue PENDING_PAYMENT orders
        List<Long> allDelivered = new java.util.ArrayList<>();
        allDelivered.add(lockedOrderId);
        for (int i = 0; i < 5; i++) {
            allDelivered.add(createAndDeliverExpiredOrder(buyer, seller, listing));
        }

        List<Long> expiredPending = new java.util.ArrayList<>();
        for (int i = 0; i < 4; i++) {
            long pendingId = postJson("/api/v1/orders", buyer, Map.of("listingId", listing.getId()))
                    .getBody().get("data").get("id").asLong();
            jdbcTemplate.update("UPDATE orders SET payment_expires_at = NOW() - INTERVAL '25 hours' WHERE id = ?", pendingId);
            expiredPending.add(pendingId);
        }

        ExecutorService workers = Executors.newFixedThreadPool(2);
        try {
            CountDownLatch ready = new CountDownLatch(2);
            CountDownLatch go = new CountDownLatch(1);
            Future<?> w1 = workers.submit(() -> {
                ready.countDown();
                go.await(5, TimeUnit.SECONDS);
                orderSchedulerService.autoReleaseExpiredDeliveries();
                orderSchedulerService.expirePendingPaymentOrders(LocalDateTime.now());
                return null;
            });
            Future<?> w2 = workers.submit(() -> {
                ready.countDown();
                go.await(5, TimeUnit.SECONDS);
                orderSchedulerService.autoReleaseExpiredDeliveries();
                orderSchedulerService.expirePendingPaymentOrders(LocalDateTime.now());
                return null;
            });

            assertThat(ready.await(5, TimeUnit.SECONDS)).isTrue();
            go.countDown();
            w1.get(20, TimeUnit.SECONDS);
            w2.get(20, TimeUnit.SECONDS);
        } finally {
            workers.shutdownNow();
        }

        for (Long id : allDelivered) {
            assertThat(orderRepository.findById(id).orElseThrow().getStatus()).isEqualTo(Order.OrderStatus.RELEASED);
        }
        for (Long id : expiredPending) {
            assertThat(orderRepository.findById(id).orElseThrow().getStatus()).isEqualTo(Order.OrderStatus.CANCELLED);
        }
        assertThat(getJson("/api/v1/wallet", seller).getBody().get("data").get("availableBalance").asLong())
                .isEqualTo(7L * 9_000L);
        assertThat(getCounterValue("marketforge.scheduler.failures", "auto_release") - failuresBefore).isEqualTo(0.0);
    }

    @Test
    @DisplayName("24h auto-release warning sends at most one notification per order across concurrent workers")
    void sendAutoReleaseWarningsSendsAtMostOncePerOrder() throws Exception {
        User buyer = createBuyer("schedwarn");
        User seller = createSeller("schedwarn");
        Listing listing = createActiveListing(seller, 10_000L, 2);

        long orderId = createFundedOrder(buyer, listing);
        assertThat(postJson("/api/v1/orders/" + orderId + "/deliver", seller, Map.of("notes", "Warn test"))
                .getStatusCode()).isEqualTo(HttpStatus.OK);
        jdbcTemplate.update("UPDATE orders SET auto_release_at = NOW() + INTERVAL '23 hours 30 minutes' WHERE id = ?", orderId);

        long beforeCount = countWarningNotifications(buyer.getId(), orderId);

        ExecutorService pool = Executors.newFixedThreadPool(2);
        try {
            CountDownLatch ready = new CountDownLatch(2);
            CountDownLatch go = new CountDownLatch(1);
            Future<?> f1 = pool.submit(() -> {
                ready.countDown();
                go.await(5, TimeUnit.SECONDS);
                orderSchedulerService.sendAutoReleaseWarnings();
                return null;
            });
            Future<?> f2 = pool.submit(() -> {
                ready.countDown();
                go.await(5, TimeUnit.SECONDS);
                orderSchedulerService.sendAutoReleaseWarnings();
                return null;
            });
            assertThat(ready.await(5, TimeUnit.SECONDS)).isTrue();
            go.countDown();
            f1.get(15, TimeUnit.SECONDS);
            f2.get(15, TimeUnit.SECONDS);
        } finally {
            pool.shutdownNow();
        }

        // Third sequential sweep
        orderSchedulerService.sendAutoReleaseWarnings();

        long afterCount = countWarningNotifications(buyer.getId(), orderId);
        assertThat(afterCount - beforeCount)
                .as("Buyer must receive exactly 1 auto-release warning notification per order")
                .isEqualTo(1L);
    }

    @Test
    @DisplayName("Review autoRevealExpiredReviews reveals expired reviews safely under concurrency")
    void reviewAutoRevealConcurrentWorkersSafe() throws Exception {
        User buyer = createBuyer("schedrev");
        User seller = createSeller("schedrev");
        Listing listing = createActiveListing(seller, 10_000L, 2);

        long order1 = createAndDeliverOrderAndConfirm(buyer, seller, listing);
        long order2 = createAndDeliverOrderAndConfirm(buyer, seller, listing);

        Review r1 = reviewRepository.saveAndFlush(Review.builder()
                .order(orderRepository.findById(order1).orElseThrow())
                .listing(listing)
                .reviewer(buyer)
                .targetUser(seller)
                .seller(seller)
                .reviewType(ReviewType.BUYER_TO_SELLER)
                .rating(5)
                .comment("Great delivery 1")
                .isRevealed(false)
                .autoRevealAt(LocalDateTime.now().minusHours(2))
                .build());
        Review r2 = reviewRepository.saveAndFlush(Review.builder()
                .order(orderRepository.findById(order2).orElseThrow())
                .listing(listing)
                .reviewer(buyer)
                .targetUser(seller)
                .seller(seller)
                .reviewType(ReviewType.BUYER_TO_SELLER)
                .rating(4)
                .comment("Great delivery 2")
                .isRevealed(false)
                .autoRevealAt(LocalDateTime.now().minusHours(1))
                .build());

        ExecutorService pool = Executors.newFixedThreadPool(2);
        try {
            CountDownLatch ready = new CountDownLatch(2);
            CountDownLatch go = new CountDownLatch(1);
            Future<?> f1 = pool.submit(() -> {
                ready.countDown();
                go.await(5, TimeUnit.SECONDS);
                reviewService.autoRevealExpiredReviews();
                return null;
            });
            Future<?> f2 = pool.submit(() -> {
                ready.countDown();
                go.await(5, TimeUnit.SECONDS);
                reviewService.autoRevealExpiredReviews();
                return null;
            });
            assertThat(ready.await(5, TimeUnit.SECONDS)).isTrue();
            go.countDown();
            f1.get(15, TimeUnit.SECONDS);
            f2.get(15, TimeUnit.SECONDS);
        } finally {
            pool.shutdownNow();
        }

        assertThat(reviewRepository.findById(r1.getId()).orElseThrow().getIsRevealed()).isTrue();
        assertThat(reviewRepository.findById(r2.getId()).orElseThrow().getIsRevealed()).isTrue();
    }

    private long createAndDeliverExpiredOrder(User buyer, User seller, Listing listing) {
        long orderId = createFundedOrder(buyer, listing);
        assertThat(postJson("/api/v1/orders/" + orderId + "/deliver", seller, Map.of("notes", "Deliverable"))
                .getStatusCode()).isEqualTo(HttpStatus.OK);
        jdbcTemplate.update("UPDATE orders SET auto_release_at = NOW() - INTERVAL '2 hours' WHERE id = ?", orderId);
        return orderId;
    }

    private long createAndDeliverOrderAndConfirm(User buyer, User seller, Listing listing) {
        long orderId = createFundedOrder(buyer, listing);
        assertThat(postJson("/api/v1/orders/" + orderId + "/deliver", seller, Map.of("notes", "Deliverable"))
                .getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(postJson("/api/v1/orders/" + orderId + "/confirm", buyer, null)
                .getStatusCode()).isEqualTo(HttpStatus.OK);
        return orderId;
    }

    private long countWarningNotifications(Long userId, Long orderId) {
        return notificationRepository.findByUserIdOrderByCreatedAtDesc(userId, org.springframework.data.domain.PageRequest.of(0, 50))
                .getContent().stream()
                .filter(n -> ("/orders/" + orderId).equals(n.getLink())
                        && "Action Required: Review Delivery".equals(n.getTitle()))
                .count();
    }

    private double getCounterValue(String name, String jobTag) {
        if (meterRegistry == null) {
            return 0.0;
        }
        Counter c = meterRegistry.find(name).tag("job", jobTag).counter();
        return c != null ? c.count() : 0.0;
    }
}
