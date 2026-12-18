package com.marketforge.service;

import com.marketforge.entity.Order;
import com.marketforge.repository.OrderRepository;
import io.micrometer.core.instrument.MeterRegistry;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;

import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.List;
import java.util.Optional;
import java.util.concurrent.atomic.AtomicReference;

/**
 * Multi-instance safe order scheduler coordinating bounded batches via
 * PostgreSQL {@code FOR UPDATE SKIP LOCKED} and per-item {@code REQUIRES_NEW} transactions.
 */
@Slf4j
@Service
@RequiredArgsConstructor
public class OrderSchedulerService {

    private final OrderRepository orderRepository;
    private final OrderSchedulerWorker schedulerWorker;
    private final NotificationService notificationService;
    private final EmailService emailService;

    @Autowired(required = false)
    private MeterRegistry meterRegistry;

    @Value("${marketforge.scheduler.batch-size:50}")
    private int batchSize;

    /**
     * Auto-release DELIVERED orders where autoReleaseAt has passed.
     */
    @Scheduled(fixedDelayString = "${marketforge.scheduler.auto-release-sweep-ms:300000}")
    public void autoReleaseExpiredDeliveries() {
        LocalDateTime now = LocalDateTime.now();
        List<Long> excludedIds = new ArrayList<>();
        excludedIds.add(-1L);

        int releasedCount = 0;
        for (int attempt = 0; attempt < Math.max(1, batchSize); attempt++) {
            AtomicReference<Long> claimedIdRef = new AtomicReference<>();
            try {
                Optional<OrderSchedulerWorker.AutoReleaseOutcome> outcomeOpt =
                        schedulerWorker.claimAndAutoReleaseNext(now, excludedIds, claimedIdRef);
                if (outcomeOpt.isEmpty()) {
                    if (claimedIdRef.get() != null) {
                        excludedIds.add(claimedIdRef.get());
                        continue;
                    }
                    break;
                }
                OrderSchedulerWorker.AutoReleaseOutcome outcome = outcomeOpt.get();
                excludedIds.add(outcome.orderId());
                releasedCount++;
                incrementMetric("marketforge.scheduler.processed", "auto_release");
                dispatchPostCommitAutoReleaseNotifications(outcome.orderId());
            } catch (Exception e) {
                Long failedId = claimedIdRef.get();
                if (failedId != null) {
                    excludedIds.add(failedId);
                }
                incrementMetric("marketforge.scheduler.failures", "auto_release");
                log.error("SCHEDULER_FAILURE job=auto_release orderId={} message={}",
                        failedId, e.getMessage(), e);
                if (failedId == null) {
                    break;
                }
            }
        }
        if (releasedCount > 0) {
            log.info("Auto-release scheduler: committed {} order release(s)", releasedCount);
        }
    }

    @Scheduled(fixedDelayString = "${marketforge.orders.pending-payment-sweep-ms:300000}")
    public void expirePendingPaymentOrders() {
        expirePendingPaymentOrders(LocalDateTime.now());
    }

    public int expirePendingPaymentOrders(LocalDateTime cutoff) {
        List<Long> excludedIds = new ArrayList<>();
        excludedIds.add(-1L);

        int cancelledCount = 0;
        for (int attempt = 0; attempt < Math.max(1, batchSize); attempt++) {
            AtomicReference<Long> claimedIdRef = new AtomicReference<>();
            try {
                Optional<Long> expiredOpt = schedulerWorker.claimAndExpireNextPendingOrder(cutoff, excludedIds, claimedIdRef);
                if (expiredOpt.isEmpty()) {
                    if (claimedIdRef.get() != null) {
                        excludedIds.add(claimedIdRef.get());
                        continue;
                    }
                    break;
                }
                excludedIds.add(expiredOpt.get());
                cancelledCount++;
                incrementMetric("marketforge.scheduler.processed", "pending_expiry");
            } catch (Exception e) {
                Long failedId = claimedIdRef.get();
                if (failedId != null) {
                    excludedIds.add(failedId);
                }
                incrementMetric("marketforge.scheduler.failures", "pending_expiry");
                log.error("SCHEDULER_FAILURE job=pending_expiry orderId={} message={}",
                        failedId, e.getMessage(), e);
                if (failedId == null) {
                    break;
                }
            }
        }
        if (cancelledCount > 0) {
            log.info("Pending-payment expiry scheduler: cancelled {} overdue unpaid order(s)", cancelledCount);
        }
        return cancelledCount;
    }

    /**
     * Send a 24-hour warning notification at most once before auto-release triggers.
     */
    @Scheduled(fixedDelayString = "${marketforge.scheduler.warning-sweep-ms:3600000}")
    public void sendAutoReleaseWarnings() {
        LocalDateTime now = LocalDateTime.now();
        LocalDateTime warningThreshold = now.plusHours(24);
        LocalDateTime warningFloor = now.plusHours(23);

        List<Long> excludedIds = new ArrayList<>();
        excludedIds.add(-1L);

        for (int attempt = 0; attempt < Math.max(1, batchSize); attempt++) {
            AtomicReference<Long> claimedIdRef = new AtomicReference<>();
            try {
                Optional<OrderSchedulerWorker.WarningOutcome> warnOpt =
                        schedulerWorker.claimAndMarkNextWarning(now, warningFloor, warningThreshold, excludedIds, claimedIdRef);
                if (warnOpt.isEmpty()) {
                    if (claimedIdRef.get() != null) {
                        excludedIds.add(claimedIdRef.get());
                        continue;
                    }
                    break;
                }
                OrderSchedulerWorker.WarningOutcome warn = warnOpt.get();
                excludedIds.add(warn.orderId());
                incrementMetric("marketforge.scheduler.processed", "auto_warning");
                dispatchPostCommitWarningNotification(warn.orderId());
            } catch (Exception e) {
                Long failedId = claimedIdRef.get();
                if (failedId != null) {
                    excludedIds.add(failedId);
                }
                incrementMetric("marketforge.scheduler.failures", "auto_warning");
                log.error("SCHEDULER_FAILURE job=auto_warning orderId={} message={}",
                        failedId, e.getMessage(), e);
                if (failedId == null) {
                    break;
                }
            }
        }
    }

    private void dispatchPostCommitAutoReleaseNotifications(Long orderId) {
        try {
            Order order = orderRepository.findByIdWithParties(orderId).orElse(null);
            if (order == null) return;

            notificationService.send(order.getSeller(), "order",
                    "Payment Released — Order Completed!",
                    "Order #" + order.getOrderNumber() + " was auto-completed. " +
                    "Your earnings of $" + String.format("%.2f", order.getSellerPayoutAmount() / 100.0) +
                    " have been released to your wallet.",
                    "/wallet");

            notificationService.send(order.getBuyer(), "order",
                    "Order Auto-Completed",
                    "Order #" + order.getOrderNumber() + " was automatically marked complete " +
                    "as the review window passed. You can still leave a review.",
                    "/orders/" + order.getId());

            emailService.sendOrderCompleted(order);
        } catch (Exception e) {
            log.warn("Post-commit auto-release notification failed for orderId={}: {}", orderId, e.getMessage());
        }
    }

    private void dispatchPostCommitWarningNotification(Long orderId) {
        try {
            Order order = orderRepository.findByIdWithParties(orderId).orElse(null);
            if (order == null) return;
            notificationService.send(order.getBuyer(), "order",
                    "Action Required: Review Delivery",
                    "Order #" + order.getOrderNumber() + " will auto-complete in ~24 hours. " +
                    "Please review the delivery and approve or request revisions.",
                    "/orders/" + order.getId());
            log.info("Auto-release 24h warning sent for order #{}", order.getOrderNumber());
        } catch (Exception e) {
            log.warn("Post-commit warning notification failed for orderId={}: {}", orderId, e.getMessage());
        }
    }

    private void incrementMetric(String name, String job) {
        if (meterRegistry != null) {
            meterRegistry.counter(name, "job", job).increment();
        }
    }
}
