package com.marketforge.service;

import com.marketforge.dto.response.OrderResponse;
import com.marketforge.entity.Listing;
import com.marketforge.entity.Order;
import com.marketforge.entity.OrderStatusTransition;
import com.marketforge.entity.User;
import com.marketforge.exception.BusinessException;
import com.marketforge.exception.ConflictException;
import com.marketforge.exception.ResourceNotFoundException;
import com.marketforge.money.MoneyMath;
import com.marketforge.money.OrderCreationPolicy;
import com.marketforge.repository.*;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDateTime;
import java.util.Optional;
import java.util.UUID;

/**
 * Short-lived database transaction boundary for payment intent preparation and verified capture.
 * Called AFTER external Stripe API requests finish so row locks are never held over Stripe network I/O.
 */
@Service
@RequiredArgsConstructor
@Slf4j
public class OrderPaymentTxService {

    private final OrderRepository orderRepository;
    private final ListingRepository listingRepository;
    private final CustomOfferRepository customOfferRepository;
    private final JobPostRepository jobPostRepository;
    private final JobProposalRepository jobProposalRepository;
    private final OrderStatusTransitionRepository transitionRepository;
    private final LockTimeoutService lockTimeoutService;
    private final OrderStateMachine orderStateMachine;
    private final OrderCreationPolicy orderCreationPolicy;
    private final LedgerService ledgerService;
    private final OrderService orderService;
    private final PendingOrderLockReleaseService lockReleaseService;
    private final NotificationService notificationService;
    private final EmailService emailService;

    @Value("${stripe.platform-fee-percent:10}")
    private int platformFeePercent;

    @Value("${marketforge.orders.pending-payment-expiry-hours:24}")
    private long pendingPaymentExpiryHours;

    @Transactional
    public Order createPendingListingOrder(User buyer, Long listingId, long requestedAmountMinor, String requestedCurrency) {
        Listing listing = listingRepository.findById(listingId)
                .orElseThrow(() -> new ResourceNotFoundException("Listing", listingId));

        if (listing.getStatus() != Listing.ListingStatus.ACTIVE) {
            throw new BusinessException("LISTING_NOT_ACTIVE", "This listing is not currently available");
        }

        User seller = listing.getSellerProfile().getUser();
        if (seller.getId().equals(buyer.getId())) {
            throw new BusinessException("SELF_ORDER", "You cannot order your own listing");
        }

        String normalizedCurrency = orderCreationPolicy.validateNewOrder(listing.getPriceAmount(), requestedCurrency);
        if (!normalizedCurrency.equalsIgnoreCase(listing.getCurrency())) {
            throw new BusinessException("CURRENCY_MISMATCH", "Currency does not match listing currency");
        }
        if (requestedAmountMinor != listing.getPriceAmount()) {
            throw new BusinessException("AMOUNT_MISMATCH",
                    "Requested payment amount does not match listing price (" + listing.getPriceAmount() + " cents)");
        }

        int rateBps = MoneyMath.percentToBps(platformFeePercent);
        MoneyMath.FeeSplit split = MoneyMath.calculateFeeAndSeller(listing.getPriceAmount(), rateBps);
        LocalDateTime now = LocalDateTime.now();

        Order order = Order.builder()
                .orderNumber("MF-" + UUID.randomUUID().toString().substring(0, 8).toUpperCase())
                .listing(listing)
                .buyer(buyer)
                .seller(seller)
                .status(Order.OrderStatus.PENDING_PAYMENT)
                .refundStatus(Order.RefundStatus.NONE)
                .paymentExpiresAt(now.plusHours(pendingPaymentExpiryHours))
                .amountTotal(split.amountMinor())
                .platformFeeAmount(split.feeMinor())
                .sellerPayoutAmount(split.sellerMinor())
                .platformFeeRateBps(rateBps)
                .cumulativeRefundedAmount(0L)
                .feeReversedAmount(0L)
                .currency(normalizedCurrency)
                .expectedDeliveryAt(now.plusDays(listing.getDeliveryDays()))
                .build();

        order = orderRepository.save(order);
        transitionRepository.save(OrderStatusTransition.builder()
                .order(order)
                .fromStatus(null)
                .toStatus(Order.OrderStatus.PENDING_PAYMENT.name().toLowerCase())
                .triggeredBy(buyer)
                .actor(orderStateMachine.formatActor(OrderStateMachine.ActorType.BUYER, buyer))
                .reason("Checkout initialized; awaiting Stripe payment")
                .build());
        return order;
    }

    @Transactional(readOnly = true)
    public OrderSummaryForIntent loadOrderForIntentCreation(User buyer, Long orderId, long requestedAmountMinor, String requestedCurrency) {
        Order order = orderRepository.findById(orderId)
                .orElseThrow(() -> new ResourceNotFoundException("Order", orderId));

        if (!order.getBuyer().getId().equals(buyer.getId()) && !Boolean.TRUE.equals(buyer.getIsAdmin())) {
            throw new BusinessException("FORBIDDEN", "Only the buyer can pay for this order");
        }
        if (order.getStatus() != Order.OrderStatus.PENDING_PAYMENT) {
            throw new ConflictException("ORDER_NOT_PAYABLE", "Order cannot be paid in state: " + order.getStatus());
        }
        String normalizedCurrency = orderCreationPolicy.validateNewOrder(order.getAmountTotal(), requestedCurrency);
        if (!normalizedCurrency.equalsIgnoreCase(order.getCurrency())) {
            throw new BusinessException("CURRENCY_MISMATCH", "Currency does not match order currency");
        }
        if (requestedAmountMinor != order.getAmountTotal()) {
            throw new BusinessException("AMOUNT_MISMATCH",
                    "Requested payment amount does not match order total (" + order.getAmountTotal() + " cents)");
        }
        return new OrderSummaryForIntent(order.getId(), order.getAmountTotal(), order.getCurrency());
    }

    public record OrderSummaryForIntent(Long orderId, long amountTotal, String currency) {}

    @Transactional
    public OrderResponse confirmVerifiedPayment(
            User buyer,
            Long orderId,
            String paymentIntentId,
            Long verifiedAmountMinor,
            String verifiedCurrency,
            String chargeId,
            boolean isWebhook) {

        lockTimeoutService.applyLockTimeout();
        Order order = orderRepository.findByIdForUpdate(orderId)
                .orElseThrow(() -> new ResourceNotFoundException("Order", orderId));

        if (!isWebhook && buyer != null
                && !order.getBuyer().getId().equals(buyer.getId())
                && !Boolean.TRUE.equals(buyer.getIsAdmin())) {
            throw new BusinessException("FORBIDDEN", "Only the buyer can fund this order");
        }

        if (verifiedAmountMinor == null || verifiedAmountMinor.longValue() != order.getAmountTotal()) {
            throw new BusinessException("PAYMENT_AMOUNT_MISMATCH",
                    "Stripe PaymentIntent amount does not match order amount");
        }
        if (verifiedCurrency == null || !verifiedCurrency.equalsIgnoreCase(order.getCurrency())) {
            throw new BusinessException("PAYMENT_CURRENCY_MISMATCH",
                    "Stripe PaymentIntent currency does not match order currency");
        }

        // Idempotent retry OR late out-of-order webhook after order cancellation
        if (order.getStatus() != Order.OrderStatus.PENDING_PAYMENT) {
            if (isWebhook
                    && order.getStatus() == Order.OrderStatus.CANCELLED
                    && (order.getStripePaymentIntentId() == null || paymentIntentId.equals(order.getStripePaymentIntentId()))) {
                log.warn("Out-of-order payment_intent.succeeded {} received for CANCELLED order #{}; flagging PENDING_STRIPE_REFUND",
                        paymentIntentId, order.getOrderNumber());
                order.setStripePaymentIntentId(paymentIntentId);
                if (chargeId != null && !chargeId.isBlank()) {
                    order.setStripeChargeId(chargeId);
                }
                order.setRefundStatus(Order.RefundStatus.PENDING_STRIPE_REFUND);
                order.setCumulativeRefundedAmount(order.getAmountTotal());
                orderRepository.save(order);

                ledgerService.recordEscrowCapture(order);
                ledgerService.recordRefund(order, order.getAmountTotal(),
                        "order:" + order.getId() + ":refund:late-webhook:" + paymentIntentId);
                transitionRepository.save(OrderStatusTransition.builder()
                        .order(order)
                        .fromStatus(Order.OrderStatus.CANCELLED.name().toLowerCase())
                        .toStatus(Order.OrderStatus.CANCELLED.name().toLowerCase())
                        .triggeredBy(null)
                        .actor("WEBHOOK:STRIPE")
                        .reason("Late payment_intent.succeeded on cancelled order (" + paymentIntentId + "); refund queued")
                        .build());
                return orderService.getOrder(order.getBuyer(), order.getId());
            }
            if (paymentIntentId.equals(order.getStripePaymentIntentId())
                    && order.getStatus() != Order.OrderStatus.CANCELLED
                    && order.getStatus() != Order.OrderStatus.FAILED
                    && order.getStatus() != Order.OrderStatus.REFUNDED) {
                return orderService.getOrder(order.getBuyer(), order.getId());
            }
            throw new ConflictException("ORDER_NOT_PAYABLE",
                    "Order is already in state " + order.getStatus() + " and cannot accept PaymentIntent " + paymentIntentId);
        }

        Optional<Order> existingForPi = orderRepository.findByStripePaymentIntentId(paymentIntentId);
        if (existingForPi.isPresent() && !existingForPi.get().getId().equals(order.getId())) {
            throw new ConflictException("PAYMENT_INTENT_ALREADY_USED",
                    "PaymentIntent " + paymentIntentId + " is already bound to another order");
        }

        Order.OrderStatus prev = orderStateMachine.requireTransition(
                order, Order.OrderStatus.IN_PROGRESS, OrderStateMachine.ActorType.SYSTEM);

        order.setStripePaymentIntentId(paymentIntentId);
        if (chargeId != null && !chargeId.isBlank()) {
            order.setStripeChargeId(chargeId);
        }
        order.setStatus(Order.OrderStatus.IN_PROGRESS);
        order.setPaymentExpiresAt(null);
        orderRepository.save(order);

        transitionRepository.save(OrderStatusTransition.builder()
                .order(order)
                .fromStatus(prev.name().toLowerCase())
                .toStatus(Order.OrderStatus.IN_PROGRESS.name().toLowerCase())
                .triggeredBy(isWebhook ? null : buyer)
                .actor(isWebhook ? "WEBHOOK:STRIPE" : "SYSTEM")
                .reason("Stripe PaymentIntent verified & escrow funded (" + paymentIntentId + ")")
                .build());

        ledgerService.recordEscrowCapture(order);

        // Finalize any awaiting custom offer or pending job proposal locks linked to this order
        customOfferRepository.findByOrderIdForUpdate(order.getId()).ifPresent(offer -> {
            offer.setStatus("accepted");
            customOfferRepository.save(offer);
        });
        jobPostRepository.findByOrderIdForUpdate(order.getId()).ifPresent(job -> {
            job.setStatus("HIRED");
            job.setHiredFreelancer(order.getSeller());
            jobPostRepository.save(job);
            jobProposalRepository.findByJobIdAndFreelancerIdForUpdate(job.getId(), order.getSeller().getId())
                    .ifPresent(prop -> {
                        prop.setStatus("ACCEPTED");
                        jobProposalRepository.save(prop);
                    });
        });

        notificationService.send(order.getSeller(), "order", "Escrow Funded & Verified",
                "Client " + order.getBuyer().getName() + " has funded escrow ($" + MoneyMath.formatMinorUnitsAsUsdString(order.getAmountTotal()) +
                        ") for order #" + order.getOrderNumber() + ". You may begin work!",
                "/orders/" + order.getId());
        emailService.sendOrderEscrowFunded(order);

        return orderService.getOrder(order.getBuyer(), order.getId());
    }

    @Transactional
    public void cancelPendingPaymentFromWebhook(Long orderId, String reason) {
        lockTimeoutService.applyLockTimeout();
        Order order = orderRepository.findByIdForUpdate(orderId).orElse(null);
        if (order == null || order.getStatus() != Order.OrderStatus.PENDING_PAYMENT) {
            return;
        }
        Order.OrderStatus prev = orderStateMachine.requireTransition(
                order, Order.OrderStatus.CANCELLED, OrderStateMachine.ActorType.SYSTEM);
        order.setStatus(Order.OrderStatus.CANCELLED);
        order.setRefundStatus(Order.RefundStatus.NONE);
        order.setPaymentExpiresAt(null);
        orderRepository.save(order);
        transitionRepository.save(OrderStatusTransition.builder()
                .order(order)
                .fromStatus(prev.name().toLowerCase())
                .toStatus(Order.OrderStatus.CANCELLED.name().toLowerCase())
                .triggeredBy(null)
                .actor("WEBHOOK:STRIPE")
                .reason(reason)
                .build());
        lockReleaseService.releaseLinkedLocks(order);
    }

    @Transactional
    public void handleChargebackCreated(
            String stripeDisputeId,
            String chargeId,
            String paymentIntentId,
            long amountMinor) {

        Order order = locateOrderByStripeRefs(stripeDisputeId, chargeId, paymentIntentId);
        if (order == null) {
            log.warn("Stripe chargeback {} references unknown charge={} pi={}", stripeDisputeId, chargeId, paymentIntentId);
            return;
        }
        lockTimeoutService.applyLockTimeout();
        order = orderRepository.findByIdForUpdate(order.getId()).orElseThrow();

        if (amountMinor <= 0L) {
            amountMinor = order.getAmountTotal();
        }
        Order.OrderStatus currentStatus = order.getStatus();
        if (currentStatus == Order.OrderStatus.IN_PROGRESS
                || currentStatus == Order.OrderStatus.DELIVERED
                || currentStatus == Order.OrderStatus.REVISION_REQUESTED) {
            Order.OrderStatus prev = orderStateMachine.requireTransition(
                    order, Order.OrderStatus.DISPUTED, OrderStateMachine.ActorType.BUYER);
            order.setStatus(Order.OrderStatus.DISPUTED);
            order.setAutoReleaseAt(null);
            transitionRepository.save(OrderStatusTransition.builder()
                    .order(order)
                    .fromStatus(prev.name().toLowerCase())
                    .toStatus(Order.OrderStatus.DISPUTED.name().toLowerCase())
                    .triggeredBy(null)
                    .actor("WEBHOOK:STRIPE")
                    .reason("Stripe chargeback opened (" + stripeDisputeId + ")")
                    .build());
        } else {
            transitionRepository.save(OrderStatusTransition.builder()
                    .order(order)
                    .fromStatus(currentStatus.name().toLowerCase())
                    .toStatus(currentStatus.name().toLowerCase())
                    .triggeredBy(null)
                    .actor("WEBHOOK:STRIPE")
                    .reason("Stripe chargeback recorded (" + stripeDisputeId + ")")
                    .build());
        }

        order.setStripeDisputeId(stripeDisputeId);
        order.setChargebackStatus("OPEN");
        orderRepository.save(order);

        ledgerService.recordChargeback(order, stripeDisputeId, amountMinor);
        notificationService.send(order.getSeller(), "dispute", "Chargeback Alert",
                "A payment dispute/chargeback (" + stripeDisputeId + ") was opened on order #" + order.getOrderNumber() + ".",
                "/orders/" + order.getId());
    }

    @Transactional
    public void handleChargebackClosed(
            String stripeDisputeId,
            String chargeId,
            String paymentIntentId,
            String stripeDisputeStatus) {

        Order order = locateOrderByStripeRefs(stripeDisputeId, chargeId, paymentIntentId);
        if (order == null) {
            return;
        }
        lockTimeoutService.applyLockTimeout();
        order = orderRepository.findByIdForUpdate(order.getId()).orElseThrow();

        if ("won".equalsIgnoreCase(stripeDisputeStatus)) {
            order.setChargebackStatus("WON");
            ledgerService.reverseChargeback(order, stripeDisputeId,
                    "Stripe chargeback won (" + stripeDisputeId + ")");
        } else {
            order.setChargebackStatus("LOST");
            if (order.getStatus() == Order.OrderStatus.DISPUTED) {
                Order.OrderStatus prev = orderStateMachine.requireTransition(
                        order, Order.OrderStatus.REFUNDED, OrderStateMachine.ActorType.ADMIN);
                order.setStatus(Order.OrderStatus.REFUNDED);
                order.setRefundStatus(Order.RefundStatus.REFUNDED);
                order.setCumulativeRefundedAmount(order.getAmountTotal());
                transitionRepository.save(OrderStatusTransition.builder()
                        .order(order)
                        .fromStatus(prev.name().toLowerCase())
                        .toStatus(Order.OrderStatus.REFUNDED.name().toLowerCase())
                        .triggeredBy(null)
                        .actor("WEBHOOK:STRIPE")
                        .reason("Stripe chargeback lost (" + stripeDisputeId + ")")
                        .build());
            }
        }
        orderRepository.save(order);
    }

    @Transactional
    public void reconcileExternalRefundFromWebhook(String chargeId, String paymentIntentId, String stripeRefundId) {
        Order order = locateOrderByStripeRefs(null, chargeId, paymentIntentId);
        if (order == null) {
            return;
        }
        lockTimeoutService.applyLockTimeout();
        order = orderRepository.findByIdForUpdate(order.getId()).orElseThrow();
        if (stripeRefundId != null && !stripeRefundId.isBlank() && order.getStripeRefundId() == null) {
            order.setStripeRefundId(stripeRefundId);
        }
        if (order.getRefundStatus() == Order.RefundStatus.PENDING_STRIPE_REFUND) {
            order.setRefundStatus(Order.RefundStatus.REFUNDED);
            order.setRefundLastError(null);
        }
        orderRepository.save(order);
    }

    private Order locateOrderByStripeRefs(String disputeId, String chargeId, String paymentIntentId) {
        if (disputeId != null && !disputeId.isBlank()) {
            Optional<Order> byDispute = orderRepository.findByStripeDisputeId(disputeId);
            if (byDispute.isPresent()) return byDispute.get();
        }
        if (chargeId != null && !chargeId.isBlank()) {
            Optional<Order> byCharge = orderRepository.findByStripeChargeId(chargeId);
            if (byCharge.isPresent()) return byCharge.get();
        }
        if (paymentIntentId != null && !paymentIntentId.isBlank()) {
            return orderRepository.findByStripePaymentIntentId(paymentIntentId).orElse(null);
        }
        return null;
    }
}
