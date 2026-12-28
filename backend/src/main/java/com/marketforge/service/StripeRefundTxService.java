package com.marketforge.service;

import com.marketforge.entity.Order;
import com.marketforge.entity.OrderStatusTransition;
import com.marketforge.repository.LockTimeoutService;
import com.marketforge.repository.OrderRepository;
import com.marketforge.repository.OrderStatusTransitionRepository;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

import java.util.List;
import java.util.Optional;

/**
 * Short-lived REQUIRES_NEW database transactions for claiming and finalizing
 * asynchronous Stripe refunds without holding row locks over Stripe network calls.
 */
@Slf4j
@Component
@RequiredArgsConstructor
public class StripeRefundTxService {

    private final OrderRepository orderRepository;
    private final OrderStatusTransitionRepository transitionRepository;
    private final LockTimeoutService lockTimeoutService;

    public record RefundCandidate(
            Long orderId,
            String orderNumber,
            String paymentIntentId,
            long refundAmountMinor
    ) {}

    @Transactional(propagation = Propagation.REQUIRES_NEW)
    public Optional<RefundCandidate> claimNextPendingRefund(int maxRetries, List<Long> excludedIds) {
        lockTimeoutService.applyLockTimeout();
        Optional<Long> idOpt = orderRepository.claimNextPendingStripeRefundOrder(maxRetries, excludedIds);
        if (idOpt.isEmpty()) {
            return Optional.empty();
        }

        Order order = orderRepository.findById(idOpt.get()).orElse(null);
        if (order == null
                || order.getRefundStatus() != Order.RefundStatus.PENDING_STRIPE_REFUND
                || order.getStripePaymentIntentId() == null
                || order.getStripePaymentIntentId().isBlank()) {
            return Optional.empty();
        }

        long refundAmountMinor = (order.getCumulativeRefundedAmount() != null && order.getCumulativeRefundedAmount() > 0L)
                ? order.getCumulativeRefundedAmount()
                : order.getAmountTotal();
        if (refundAmountMinor <= 0L) {
            return Optional.empty();
        }

        return Optional.of(new RefundCandidate(
                order.getId(),
                order.getOrderNumber(),
                order.getStripePaymentIntentId(),
                refundAmountMinor
        ));
    }

    @Transactional(propagation = Propagation.REQUIRES_NEW)
    public boolean markRefunded(Long orderId, String stripeRefundId, long refundAmountMinor) {
        lockTimeoutService.applyLockTimeout();
        Order order = orderRepository.findByIdForUpdate(orderId).orElse(null);
        if (order == null || order.getRefundStatus() == Order.RefundStatus.REFUNDED) {
            return false;
        }
        order.setRefundStatus(Order.RefundStatus.REFUNDED);
        order.setStripeRefundId(stripeRefundId);
        order.setRefundLastError(null);
        if (order.getCumulativeRefundedAmount() == null || order.getCumulativeRefundedAmount() == 0L) {
            order.setCumulativeRefundedAmount(refundAmountMinor);
        }
        orderRepository.save(order);

        transitionRepository.save(OrderStatusTransition.builder()
                .order(order)
                .fromStatus(order.getStatus().name().toLowerCase())
                .toStatus(order.getStatus().name().toLowerCase())
                .triggeredBy(null)
                .actor("SCHEDULER:STRIPE_REFUND")
                .reason("Stripe refund completed (" + stripeRefundId + ")")
                .build());
        return true;
    }

    @Transactional(propagation = Propagation.REQUIRES_NEW)
    public void markRefundFailure(Long orderId, String errorMessage, int maxRetries) {
        lockTimeoutService.applyLockTimeout();
        Order order = orderRepository.findByIdForUpdate(orderId).orElse(null);
        if (order == null || order.getRefundStatus() != Order.RefundStatus.PENDING_STRIPE_REFUND) {
            return;
        }
        int nextRetries = (order.getRefundRetryCount() != null ? order.getRefundRetryCount() : 0) + 1;
        order.setRefundRetryCount(nextRetries);
        String sanitized = errorMessage != null
                ? errorMessage.substring(0, Math.min(errorMessage.length(), 500))
                : "Stripe refund error";
        order.setRefundLastError(sanitized);
        if (nextRetries >= maxRetries) {
            order.setRefundStatus(Order.RefundStatus.FAILED);
        }
        orderRepository.save(order);
    }
}
