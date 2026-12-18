package com.marketforge.service;

import com.marketforge.entity.Order;
import com.marketforge.entity.OrderStatusTransition;
import com.marketforge.repository.LockTimeoutService;
import com.marketforge.repository.OrderRepository;
import com.marketforge.repository.OrderStatusTransitionRepository;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDateTime;
import java.util.List;

/**
 * Phase 2 — Feature C: Order Auto-Release Scheduler.
 *
 * The Order entity has an `autoReleaseAt` field set when a freelancer delivers work.
 * If the client neither approves nor requests revisions within that window (default 3 days),
 * the order auto-completes: funds are released to the freelancer automatically.
 *
 * This scheduler runs every 5 minutes and processes any overdue orders.
 */
@Slf4j
@Service
@RequiredArgsConstructor
public class OrderSchedulerService {

    private final OrderRepository orderRepository;
    private final OrderStatusTransitionRepository transitionRepository;
    private final LockTimeoutService lockTimeoutService;
    private final OrderStateMachine orderStateMachine;
    private final OrderPaymentTxService orderPaymentTxService;
    private final OrderService orderService;
    private final LedgerService ledgerService;
    private final NotificationService notificationService;
    private final EmailService emailService;

    /**
     * Auto-release DELIVERED orders where autoReleaseAt has passed.
     * Runs every 5 minutes.
     */
    @Scheduled(fixedDelay = 300_000) // 5 minutes
    @Transactional
    public void autoReleaseExpiredDeliveries() {
        List<Order> expiredOrders = orderRepository.findDeliveredOrdersReadyForAutoRelease(
                LocalDateTime.now());

        if (expiredOrders.isEmpty()) return;

        log.info("Auto-release scheduler: processing {} expired order(s)", expiredOrders.size());

        for (Order order : expiredOrders) {
            try {
                autoCompleteOrder(order);
            } catch (Exception e) {
                log.error("Failed to auto-release order #{}: {}", order.getOrderNumber(), e.getMessage(), e);
            }
        }
    }

    @Scheduled(fixedDelayString = "${marketforge.orders.pending-payment-sweep-ms:300000}")
    public void expirePendingPaymentOrders() {
        expirePendingPaymentOrders(LocalDateTime.now());
    }

    public int expirePendingPaymentOrders(LocalDateTime cutoff) {
        List<Long> expiredIds = orderRepository.findExpiredPendingPaymentOrderIds(cutoff);
        if (expiredIds.isEmpty()) {
            return 0;
        }
        int cancelledCount = 0;
        for (Long orderId : expiredIds) {
            try {
                if (orderPaymentTxService.expirePendingPaymentOrder(orderId, cutoff)) {
                    cancelledCount++;
                }
            } catch (Exception e) {
                log.error("Failed to expire pending payment order #{}: {}", orderId, e.getMessage(), e);
            }
        }
        if (cancelledCount > 0) {
            log.info("Pending-payment expiry scheduler: cancelled {} overdue unpaid order(s)", cancelledCount);
        }
        return cancelledCount;
    }

    /**
     * Send a 24-hour warning notification before auto-release triggers.
     * Runs every hour.
     */
    @Scheduled(fixedDelay = 3_600_000) // 1 hour
    @Transactional
    public void sendAutoReleaseWarnings() {
        LocalDateTime warningThreshold = LocalDateTime.now().plusHours(24);
        LocalDateTime warningFloor    = LocalDateTime.now().plusHours(23);

        List<Order> soonToRelease = orderRepository
                .findDeliveredOrdersAutoReleaseBetween(warningFloor, warningThreshold);

        for (Order order : soonToRelease) {
            try {
                notificationService.send(order.getBuyer(), "order",
                        "Action Required: Review Delivery",
                        "Order #" + order.getOrderNumber() + " will auto-complete in ~24 hours. " +
                        "Please review the delivery and approve or request revisions.",
                        "/orders/" + order.getId());
                log.info("Auto-release 24h warning sent for order #{}", order.getOrderNumber());
            } catch (Exception e) {
                log.warn("Failed to send auto-release warning for order #{}: {}", order.getOrderNumber(), e.getMessage());
            }
        }
    }

    private void autoCompleteOrder(Order candidate) {
        lockTimeoutService.applyLockTimeout();
        Order order = orderRepository.findByIdForUpdate(candidate.getId()).orElse(null);
        LocalDateTime now = LocalDateTime.now();
        if (order == null
                || order.getStatus() != Order.OrderStatus.DELIVERED
                || order.getAutoReleaseAt() == null
                || order.getAutoReleaseAt().isAfter(now)) {
            return;
        }

        Order.OrderStatus prev = orderStateMachine.requireTransition(
                order, Order.OrderStatus.RELEASED, OrderStateMachine.ActorType.SYSTEM);

        log.info("Auto-completing order #{} (autoReleaseAt={})", order.getOrderNumber(), order.getAutoReleaseAt());

        order.setStatus(Order.OrderStatus.RELEASED);
        order.setAutoReleaseAt(null);
        order.setReleasedAt(now);
        orderRepository.save(order);

        transitionRepository.save(OrderStatusTransition.builder()
                .order(order)
                .fromStatus(prev.name().toLowerCase())
                .toStatus(Order.OrderStatus.RELEASED.name().toLowerCase())
                .triggeredBy(null)
                .actor("SYSTEM")
                .reason("Auto-released after 72-hour review window")
                .build());

        // Release escrow to freelancer via double-entry ledger
        ledgerService.recordOrderCompletion(order);

        // Notify both parties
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
        log.info("Order #{} auto-completed and earnings released.", order.getOrderNumber());
    }
}
