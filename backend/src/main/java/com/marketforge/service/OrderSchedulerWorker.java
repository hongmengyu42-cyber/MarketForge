package com.marketforge.service;

import com.marketforge.entity.Order;
import com.marketforge.entity.OrderStatusTransition;
import com.marketforge.entity.Review;
import com.marketforge.repository.OrderRepository;
import com.marketforge.repository.OrderStatusTransitionRepository;
import com.marketforge.repository.ReviewRepository;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDateTime;
import java.util.List;
import java.util.Optional;
import java.util.concurrent.atomic.AtomicReference;

/**
 * Isolated REQUIRES_NEW transaction worker for scheduled background jobs.
 * Each method claims at most one row using PostgreSQL {@code FOR UPDATE SKIP LOCKED},
 * mutates state + ledger atomically for that single item, and commits/rolls back
 * independently from all other items in the batch.
 */
@Slf4j
@Component
@RequiredArgsConstructor
public class OrderSchedulerWorker {

    private final OrderRepository orderRepository;
    private final OrderStatusTransitionRepository transitionRepository;
    private final OrderStateMachine orderStateMachine;
    private final LedgerService ledgerService;
    private final PendingOrderLockReleaseService lockReleaseService;
    private final ReviewRepository reviewRepository;

    public record AutoReleaseOutcome(Long orderId, String orderNumber) {}

    public record WarningOutcome(Long orderId, String orderNumber) {}

    @Transactional(propagation = Propagation.REQUIRES_NEW)
    public Optional<AutoReleaseOutcome> claimAndAutoReleaseNext(
            LocalDateTime now,
            List<Long> excludedIds,
            AtomicReference<Long> claimedOrderIdRef) {

        Optional<Long> idOpt = orderRepository.claimNextDeliveredOrderForAutoRelease(now, excludedIds);
        if (idOpt.isEmpty()) {
            return Optional.empty();
        }
        Long orderId = idOpt.get();
        claimedOrderIdRef.set(orderId);

        Order order = orderRepository.findById(orderId).orElse(null);
        if (order == null
                || order.getStatus() != Order.OrderStatus.DELIVERED
                || order.getAutoReleaseAt() == null
                || order.getAutoReleaseAt().isAfter(now)) {
            return Optional.empty();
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

        ledgerService.recordOrderCompletion(order);

        return Optional.of(new AutoReleaseOutcome(order.getId(), order.getOrderNumber()));
    }

    @Transactional(propagation = Propagation.REQUIRES_NEW)
    public Optional<Long> claimAndExpireNextPendingOrder(
            LocalDateTime cutoff,
            List<Long> excludedIds,
            AtomicReference<Long> claimedOrderIdRef) {

        Optional<Long> idOpt = orderRepository.claimNextExpiredPendingPaymentOrder(cutoff, excludedIds);
        if (idOpt.isEmpty()) {
            return Optional.empty();
        }
        Long orderId = idOpt.get();
        claimedOrderIdRef.set(orderId);

        Order order = orderRepository.findById(orderId).orElse(null);
        if (order == null
                || order.getStatus() != Order.OrderStatus.PENDING_PAYMENT
                || order.getPaymentExpiresAt() == null
                || order.getPaymentExpiresAt().isAfter(cutoff)) {
            return Optional.empty();
        }

        Order.OrderStatus prev = orderStateMachine.requireTransition(
                order, Order.OrderStatus.CANCELLED, OrderStateMachine.ActorType.SYSTEM);
        order.setStatus(Order.OrderStatus.CANCELLED);
        order.setRefundStatus(Order.RefundStatus.NONE);
        order.setPaymentExpiresAt(null);
        order.setAutoReleaseAt(null);
        orderRepository.save(order);

        transitionRepository.save(OrderStatusTransition.builder()
                .order(order)
                .fromStatus(prev.name().toLowerCase())
                .toStatus(Order.OrderStatus.CANCELLED.name().toLowerCase())
                .triggeredBy(null)
                .actor("SYSTEM")
                .reason("Expired after pending payment timeout")
                .build());

        lockReleaseService.releaseLinkedLocks(order);
        return Optional.of(order.getId());
    }

    @Transactional(propagation = Propagation.REQUIRES_NEW)
    public Optional<WarningOutcome> claimAndMarkNextWarning(
            LocalDateTime now,
            LocalDateTime warningFloor,
            LocalDateTime warningThreshold,
            List<Long> excludedIds,
            AtomicReference<Long> claimedOrderIdRef) {

        Optional<Long> idOpt = orderRepository.claimNextDeliveredOrderForWarning(warningFloor, warningThreshold, excludedIds);
        if (idOpt.isEmpty()) {
            return Optional.empty();
        }
        Long orderId = idOpt.get();
        claimedOrderIdRef.set(orderId);

        Order order = orderRepository.findById(orderId).orElse(null);
        if (order == null || order.getAutoReleaseWarningSentAt() != null) {
            return Optional.empty();
        }
        order.setAutoReleaseWarningSentAt(now);
        orderRepository.save(order);
        return Optional.of(new WarningOutcome(order.getId(), order.getOrderNumber()));
    }

    @Transactional(propagation = Propagation.REQUIRES_NEW)
    public Optional<ReviewRevealOutcome> claimAndRevealNextReview(
            LocalDateTime now,
            List<Long> excludedIds,
            AtomicReference<Long> claimedReviewIdRef) {

        Optional<Long> idOpt = reviewRepository.claimNextExpiredReviewForReveal(now, excludedIds);
        if (idOpt.isEmpty()) {
            return Optional.empty();
        }
        Long reviewId = idOpt.get();
        claimedReviewIdRef.set(reviewId);

        Review review = reviewRepository.findById(reviewId).orElse(null);
        if (review == null || Boolean.TRUE.equals(review.getIsRevealed())) {
            return Optional.empty();
        }
        review.setIsRevealed(true);
        review.setRevealedAt(now);
        reviewRepository.save(review);

        Long listingId = review.getListing() != null ? review.getListing().getId() : null;
        Long sellerId = review.getSeller() != null ? review.getSeller().getId() : null;
        return Optional.of(new ReviewRevealOutcome(review.getId(), listingId, sellerId));
    }

    public record ReviewRevealOutcome(Long reviewId, Long listingId, Long sellerId) {}
}
