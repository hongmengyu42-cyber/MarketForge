package com.marketforge.service;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.marketforge.dto.request.CreateMilestoneRequest;
import com.marketforge.dto.request.CreateOrderRequest;
import com.marketforge.dto.request.DeliverOrderRequest;
import com.marketforge.dto.request.RequestRevisionRequest;
import com.marketforge.dto.request.SubmitRequirementsRequest;
import com.marketforge.dto.response.OrderResponse;
import com.marketforge.entity.*;
import com.marketforge.exception.BusinessException;
import com.marketforge.exception.ResourceNotFoundException;
import com.marketforge.money.MoneyMath;
import com.marketforge.money.OrderCreationPolicy;
import com.marketforge.repository.*;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.data.domain.*;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDateTime;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

@Service
@RequiredArgsConstructor
@Slf4j
public class OrderService {

    private final OrderRepository orderRepository;
    private final ListingRepository listingRepository;
    private final OrderStatusTransitionRepository transitionRepository;
    private final OrderDeliveryRepository deliveryRepository;
    private final OrderMilestoneRepository milestoneRepository;
    private final ReviewRepository reviewRepository;
    private final ConversationRepository conversationRepository;
    private final DisputeRepository disputeRepository;
    private final LockTimeoutService lockTimeoutService;
    private final OrderStateMachine orderStateMachine;
    private final PendingOrderLockReleaseService lockReleaseService;
    private final LedgerService ledgerService;
    private final NotificationService notificationService;
    private final EmailService emailService;
    private final OrderCreationPolicy orderCreationPolicy;
    private final ObjectMapper objectMapper = new ObjectMapper();

    @Value("${stripe.platform-fee-percent:10}")
    private int platformFeePercent;

    @Value("${marketforge.orders.pending-payment-expiry-hours:24}")
    private long pendingPaymentExpiryHours;

    @Transactional(readOnly = true)
    public Page<OrderResponse> getOrders(User user, String role, int page, int size) {
        Pageable pageable = PageRequest.of(page, size, Sort.by("createdAt").descending());
        Page<Order> orders;
        if ("seller".equals(role)) {
            orders = orderRepository.findBySellerId(user.getId(), pageable);
        } else {
            orders = orderRepository.findByBuyerId(user.getId(), pageable);
        }
        return orders.map(OrderResponse::from);
    }

    @Transactional(readOnly = true)
    public OrderResponse getOrder(User user, Long id) {
        Order order = orderRepository.findById(id)
                .orElseThrow(() -> new ResourceNotFoundException("Order", id));
        if (!order.getBuyer().getId().equals(user.getId()) && !order.getSeller().getId().equals(user.getId())
                && !Boolean.TRUE.equals(user.getIsAdmin())) {
            throw new BusinessException("FORBIDDEN", "You do not have access to this order");
        }

        List<OrderDelivery> deliveries = deliveryRepository.findByOrderIdOrderByCreatedAtDesc(id);
        List<OrderMilestone> milestones = milestoneRepository.findByOrderIdOrderByMilestoneIndexAsc(id);
        List<OrderStatusTransition> transitions = transitionRepository.findByOrderIdOrderByCreatedAtAsc(id);
        List<Review> orderReviews = reviewRepository.findByOrderId(id);
        Review review = orderReviews.stream()
                .filter(r -> Boolean.TRUE.equals(r.getIsRevealed()) || (user != null && r.getReviewer() != null && r.getReviewer().getId().equals(user.getId())))
                .findFirst()
                .orElse(null);

        Long conversationId = null;
        if (order.getListing() != null) {
            Optional<Conversation> conv = conversationRepository.findByListingIdAndBuyerIdAndSellerId(
                    order.getListing().getId(), order.getBuyer().getId(), order.getSeller().getId());
            if (conv.isPresent()) {
                conversationId = conv.get().getId();
            }
        }
        if (conversationId == null) {
            Optional<Conversation> conv = conversationRepository.findByBuyerIdAndSellerId(
                    order.getBuyer().getId(), order.getSeller().getId());
            if (conv.isPresent()) {
                conversationId = conv.get().getId();
            }
        }

        return OrderResponse.from(order, deliveries, milestones, transitions, review, conversationId);
    }

    @Transactional
    public OrderResponse createOrder(User buyer, CreateOrderRequest req) {
        Listing listing = listingRepository.findById(req.getListingId())
                .orElseThrow(() -> new ResourceNotFoundException("Listing", req.getListingId()));

        if (listing.getStatus() != Listing.ListingStatus.ACTIVE) {
            throw new BusinessException("LISTING_NOT_ACTIVE", "This listing is not currently available");
        }

        User seller = listing.getSellerProfile().getUser();
        if (seller.getId().equals(buyer.getId())) {
            throw new BusinessException("SELF_ORDER", "You cannot order your own listing");
        }

        long totalCents = listing.getPriceAmount();
        String currency = orderCreationPolicy.validateNewOrder(totalCents, listing.getCurrency());
        int rateBps = MoneyMath.percentToBps(platformFeePercent);
        MoneyMath.FeeSplit split = MoneyMath.calculateFeeAndSeller(totalCents, rateBps);
        LocalDateTime now = LocalDateTime.now();

        Order order = Order.builder()
                .orderNumber("MF-" + UUID.randomUUID().toString().substring(0, 8).toUpperCase())
                .listing(listing).buyer(buyer).seller(seller)
                .status(Order.OrderStatus.PENDING_PAYMENT)
                .refundStatus(Order.RefundStatus.NONE)
                .paymentExpiresAt(now.plusHours(pendingPaymentExpiryHours))
                .amountTotal(split.amountMinor())
                .platformFeeAmount(split.feeMinor())
                .sellerPayoutAmount(split.sellerMinor())
                .platformFeeRateBps(rateBps)
                .cumulativeRefundedAmount(0L)
                .feeReversedAmount(0L)
                .currency(currency)
                .expectedDeliveryAt(now.plusDays(listing.getDeliveryDays()))
                .build();

        order = orderRepository.save(order);
        recordTransition(order, null, Order.OrderStatus.PENDING_PAYMENT, OrderStateMachine.ActorType.BUYER, buyer,
                "Order created; awaiting Stripe escrow payment");

        return getOrder(buyer, order.getId());
    }

    @Transactional
    public OrderResponse submitRequirements(User buyer, Long orderId, SubmitRequirementsRequest req) {
        lockTimeoutService.applyLockTimeout();
        Order order = orderRepository.findByIdForUpdate(orderId)
                .orElseThrow(() -> new ResourceNotFoundException("Order", orderId));

        if (!order.getBuyer().getId().equals(buyer.getId())) {
            throw new BusinessException("FORBIDDEN", "Only the buyer can submit requirements for this order");
        }

        order.setRequirements(req.getRequirements());
        if (order.getRequirementsSubmittedAt() == null) {
            order.setRequirementsSubmittedAt(LocalDateTime.now());
        }
        orderRepository.save(order);

        recordTransition(order, order.getStatus(), order.getStatus(), OrderStateMachine.ActorType.BUYER, buyer,
                "Project requirements submitted by client");

        notificationService.send(order.getSeller(), "order", "Requirements Submitted",
                "Client submitted project requirements for order #" + order.getOrderNumber(), "/orders/" + order.getId());

        return getOrder(buyer, orderId);
    }

    @Transactional
    public OrderResponse deliverOrder(User seller, Long orderId, DeliverOrderRequest req) {
        lockTimeoutService.applyLockTimeout();
        Order order = orderRepository.findByIdForUpdate(orderId)
                .orElseThrow(() -> new ResourceNotFoundException("Order", orderId));

        if (!order.getSeller().getId().equals(seller.getId())) {
            throw new BusinessException("FORBIDDEN", "Only the assigned seller can deliver work for this order");
        }
        Order.OrderStatus prev = orderStateMachine.requireTransition(
                order, Order.OrderStatus.DELIVERED, OrderStateMachine.ActorType.SELLER);

        String attachmentsJson = null;
        if (req.getAttachments() != null && !req.getAttachments().isEmpty()) {
            try {
                attachmentsJson = objectMapper.writeValueAsString(req.getAttachments());
            } catch (Exception e) {
                log.warn("Failed to serialize attachments list to JSON", e);
                attachmentsJson = String.join(",", req.getAttachments());
            }
        }

        // Save delivery record
        deliveryRepository.save(OrderDelivery.builder()
                .order(order)
                .seller(seller)
                .notes(req.getNotes())
                .sourceUrl(req.getSourceUrl())
                .attachments(attachmentsJson)
                .build());

        order.setStatus(Order.OrderStatus.DELIVERED);
        order.setDeliveredAt(LocalDateTime.now());
        order.setAutoReleaseAt(LocalDateTime.now().plusHours(72));
        order.setAutoReleaseWarningSentAt(null);
        orderRepository.save(order);

        recordTransition(order, prev, Order.OrderStatus.DELIVERED, OrderStateMachine.ActorType.SELLER, seller,
                "Work deliverable submitted: " + (req.getNotes() != null && req.getNotes().length() > 60
                        ? req.getNotes().substring(0, 60) + "..." : req.getNotes()));

        notificationService.send(order.getBuyer(), "order", "Order Delivered!",
                "Freelancer has delivered finished work for order #" + order.getOrderNumber() + ". Please review within 72 hours.", "/orders/" + order.getId());

        return getOrder(seller, orderId);
    }

    @Transactional
    public OrderResponse requestRevision(User buyer, Long orderId, RequestRevisionRequest req) {
        lockTimeoutService.applyLockTimeout();
        Order order = orderRepository.findByIdForUpdate(orderId)
                .orElseThrow(() -> new ResourceNotFoundException("Order", orderId));

        if (!order.getBuyer().getId().equals(buyer.getId())) {
            throw new BusinessException("FORBIDDEN", "Only the buyer can request revisions for this order");
        }
        Order.OrderStatus prev = orderStateMachine.requireTransition(
                order, Order.OrderStatus.REVISION_REQUESTED, OrderStateMachine.ActorType.BUYER);

        order.setStatus(Order.OrderStatus.REVISION_REQUESTED);
        order.setAutoReleaseAt(null);
        orderRepository.save(order);

        String reasonNote = (req.getReason() != null ? "[" + req.getReason() + "] " : "") + req.getNotes();
        recordTransition(order, prev, Order.OrderStatus.REVISION_REQUESTED, OrderStateMachine.ActorType.BUYER, buyer,
                "Revision requested: " + reasonNote);

        notificationService.send(order.getSeller(), "order", "Revision Requested",
                "Client requested revisions for order #" + order.getOrderNumber() + ": " + req.getNotes(), "/orders/" + order.getId());

        return getOrder(buyer, orderId);
    }

    @Transactional
    public OrderResponse confirmDelivery(User buyer, Long orderId) {
        lockTimeoutService.applyLockTimeout();
        Order order = orderRepository.findByIdForUpdate(orderId)
                .orElseThrow(() -> new ResourceNotFoundException("Order", orderId));

        if (!order.getBuyer().getId().equals(buyer.getId())) {
            throw new BusinessException("FORBIDDEN", "Only the buyer can confirm delivery and release escrow");
        }
        Order.OrderStatus prev = orderStateMachine.requireTransition(
                order, Order.OrderStatus.RELEASED, OrderStateMachine.ActorType.BUYER);

        LocalDateTime now = LocalDateTime.now();
        order.setConfirmedAt(now);
        order.setStatus(Order.OrderStatus.RELEASED);
        order.setReleasedAt(now);
        order.setAutoReleaseAt(null);
        orderRepository.save(order);
        recordTransition(order, prev, Order.OrderStatus.RELEASED, OrderStateMachine.ActorType.BUYER, buyer,
                "Buyer approved deliverable and released escrow funds");

        // Mark any remaining milestones as approved (locking Order first, then milestones)
        List<OrderMilestone> milestones = milestoneRepository.findByOrderIdForUpdateOrderByMilestoneIndexAsc(orderId);
        for (OrderMilestone m : milestones) {
            if (!"approved".equals(m.getStatus())) {
                m.setStatus("approved");
                m.setApprovedAt(LocalDateTime.now());
                milestoneRepository.save(m);
            }
        }

        ledgerService.recordOrderCompletion(order);

        notificationService.send(order.getSeller(), "order", "Payment Released!",
                "Client accepted your delivery! Funds for order #" + order.getOrderNumber() + " have been released to your balance.", "/orders/" + order.getId());

        emailService.sendOrderCompleted(order);

        return getOrder(buyer, orderId);
    }

    @Transactional
    public OrderResponse addMilestone(User user, Long orderId, CreateMilestoneRequest req) {
        lockTimeoutService.applyLockTimeout();
        Order order = orderRepository.findByIdForUpdate(orderId)
                .orElseThrow(() -> new ResourceNotFoundException("Order", orderId));

        if (!order.getBuyer().getId().equals(user.getId()) && !order.getSeller().getId().equals(user.getId())) {
            throw new BusinessException("FORBIDDEN", "You are not authorized to add milestones to this order");
        }
        if (order.getStatus() != Order.OrderStatus.IN_PROGRESS
                && order.getStatus() != Order.OrderStatus.REVISION_REQUESTED) {
            throw new BusinessException("INVALID_STATE",
                    "Milestones can only be added to funded active orders (current state: " + order.getStatus() + ")");
        }

        List<OrderMilestone> existing = milestoneRepository.findByOrderIdForUpdateOrderByMilestoneIndexAsc(orderId);
        int nextIndex = req.getMilestoneIndex() != null ? req.getMilestoneIndex() : existing.size() + 1;

        long amountCents = req.getAmount() != null ? req.getAmount() : 0L;
        if (amountCents <= 0L) {
            throw new BusinessException("INVALID_AMOUNT", "Milestone amount must be positive");
        }
        String msCurrency = MoneyMath.normalizeAndValidateUsd(req.getCurrency());
        if (!msCurrency.equalsIgnoreCase(order.getCurrency())) {
            throw new BusinessException("CURRENCY_MISMATCH", "Milestone currency must match order currency");
        }

        long allocatedSoFar = existing.stream()
                .mapToLong(m -> m.getAmountTotal() != null ? m.getAmountTotal() : 0L)
                .reduce(0L, Math::addExact);
        if (Math.addExact(allocatedSoFar, amountCents) > order.getAmountTotal()) {
            throw new BusinessException("MILESTONE_EXCEEDS_ORDER",
                    "Milestone allocation (" + Math.addExact(allocatedSoFar, amountCents)
                            + " cents) exceeds funded order escrow (" + order.getAmountTotal() + " cents)");
        }

        int rateBps = order.getPlatformFeeRateBps() != null
                ? order.getPlatformFeeRateBps()
                : MoneyMath.percentToBps(platformFeePercent);
        MoneyMath.FeeSplit indicativeSplit = MoneyMath.calculateFeeAndSeller(amountCents, rateBps);

        OrderMilestone milestone = OrderMilestone.builder()
                .order(order)
                .milestoneIndex(nextIndex)
                .title(req.getTitle())
                .description(req.getDescription())
                .amountTotal(amountCents)
                .platformFeeAmount(indicativeSplit.feeMinor())
                .sellerPayoutAmount(indicativeSplit.sellerMinor())
                .currency(msCurrency)
                .status("funded_in_escrow")
                .build();

        milestoneRepository.save(milestone);
        recordTransition(order, order.getStatus(), order.getStatus(),
                user.getId().equals(order.getBuyer().getId()) ? OrderStateMachine.ActorType.BUYER : OrderStateMachine.ActorType.SELLER,
                user, "Milestone #" + nextIndex + " added: " + req.getTitle());

        return getOrder(user, orderId);
    }

    @Transactional
    public OrderResponse deliverMilestone(User seller, Long orderId, Long milestoneId, DeliverOrderRequest req) {
        lockTimeoutService.applyLockTimeout();
        Order order = orderRepository.findByIdForUpdate(orderId)
                .orElseThrow(() -> new ResourceNotFoundException("Order", orderId));

        if (!order.getSeller().getId().equals(seller.getId())) {
            throw new BusinessException("FORBIDDEN", "Only the seller can deliver milestone deliverables");
        }
        if (order.getStatus() != Order.OrderStatus.IN_PROGRESS
                && order.getStatus() != Order.OrderStatus.REVISION_REQUESTED
                && order.getStatus() != Order.OrderStatus.DELIVERED) {
            throw new BusinessException("INVALID_STATE",
                    "Milestones cannot be delivered when order is in state: " + order.getStatus());
        }

        OrderMilestone milestone = milestoneRepository.findByIdForUpdate(milestoneId)
                .orElseThrow(() -> new ResourceNotFoundException("Milestone", milestoneId));

        if (!milestone.getOrder().getId().equals(orderId)) {
            throw new BusinessException("INVALID_OPERATION", "Milestone does not belong to this order");
        }
        if (!"funded_in_escrow".equals(milestone.getStatus())
                && !"revision_requested".equals(milestone.getStatus())) {
            throw new BusinessException("INVALID_STATE",
                    "Milestone cannot be delivered from status: " + milestone.getStatus());
        }

        milestone.setStatus("delivered");
        milestone.setDeliverableNotes(req.getNotes());
        milestone.setDeliverableUrl(req.getSourceUrl());
        milestone.setDeliveredAt(LocalDateTime.now());
        milestoneRepository.save(milestone);

        recordTransition(order, order.getStatus(), order.getStatus(), OrderStateMachine.ActorType.SELLER, seller,
                "Milestone #" + milestone.getMilestoneIndex() + " deliverable submitted: " + milestone.getTitle());

        notificationService.send(order.getBuyer(), "order", "Milestone Delivered",
                "Freelancer submitted deliverable for milestone: " + milestone.getTitle(), "/orders/" + order.getId());

        emailService.sendMilestoneDelivered(order, milestone);

        return getOrder(seller, orderId);
    }

    @Transactional
    public OrderResponse approveMilestone(User buyer, Long orderId, Long milestoneId) {
        lockTimeoutService.applyLockTimeout();
        Order order = orderRepository.findByIdForUpdate(orderId)
                .orElseThrow(() -> new ResourceNotFoundException("Order", orderId));

        if (!order.getBuyer().getId().equals(buyer.getId())) {
            throw new BusinessException("FORBIDDEN", "Only the buyer can approve milestones");
        }
        if (order.getStatus() != Order.OrderStatus.IN_PROGRESS
                && order.getStatus() != Order.OrderStatus.REVISION_REQUESTED
                && order.getStatus() != Order.OrderStatus.DELIVERED) {
            throw new BusinessException("INVALID_STATE",
                    "Milestones cannot be approved when order is in state: " + order.getStatus());
        }

        List<OrderMilestone> all = milestoneRepository.findByOrderIdForUpdateOrderByMilestoneIndexAsc(orderId);
        OrderMilestone milestone = all.stream()
                .filter(m -> m.getId().equals(milestoneId))
                .findFirst()
                .orElseThrow(() -> {
                    if (milestoneRepository.existsById(milestoneId)) {
                        return new BusinessException("INVALID_OPERATION", "Milestone does not belong to this order");
                    }
                    return new ResourceNotFoundException("Milestone", milestoneId);
                });

        if (!"delivered".equals(milestone.getStatus())) {
            throw new BusinessException("INVALID_STATE",
                    "Milestone must be in 'delivered' status before approval (current: " + milestone.getStatus() + ")");
        }

        int rateBps = order.getPlatformFeeRateBps() != null
                ? order.getPlatformFeeRateBps()
                : MoneyMath.percentToBps(platformFeePercent);
        long releasedBefore = order.getReleasedMilestoneAmount() != null ? order.getReleasedMilestoneAmount() : 0L;
        long feeBookedBefore = order.getReleasedMilestoneFeeAmount() != null ? order.getReleasedMilestoneFeeAmount() : 0L;
        long sellerBookedBefore = order.getReleasedMilestoneSellerAmount() != null ? order.getReleasedMilestoneSellerAmount() : 0L;

        MoneyMath.CumulativeReleaseDelta delta = MoneyMath.computeCumulativeReleaseDelta(
                order.getAmountTotal(),
                rateBps,
                milestone.getAmountTotal(),
                releasedBefore,
                feeBookedBefore,
                sellerBookedBefore
        );

        milestone.setPlatformFeeAmount(delta.feeDeltaMinor());
        milestone.setSellerPayoutAmount(delta.sellerDeltaMinor());
        milestone.setStatus("approved");
        milestone.setApprovedAt(LocalDateTime.now());
        milestoneRepository.save(milestone);

        order.setReleasedMilestoneAmount(delta.cumulativeReleasedMinor());
        order.setReleasedMilestoneFeeAmount(delta.cumulativeFeeMinor());
        order.setReleasedMilestoneSellerAmount(delta.cumulativeSellerMinor());
        orderRepository.save(order);

        // Record partial milestone release in double-entry ledger using cumulative fee delta
        ledgerService.recordMilestonePartialRelease(order, milestone);

        recordTransition(order, order.getStatus(), order.getStatus(), OrderStateMachine.ActorType.BUYER, buyer,
                "Milestone #" + milestone.getMilestoneIndex() + " approved & escrow partially released: " + milestone.getTitle());

        notificationService.send(order.getSeller(), "order", "Milestone Escrow Released!",
                "Client approved milestone #" + milestone.getMilestoneIndex() + " (" + milestone.getTitle() +
                        ")! $" + MoneyMath.formatMinorUnitsAsUsdString(delta.sellerDeltaMinor()) +
                        " has been released to your available balance.", "/orders/" + order.getId());

        emailService.sendMilestoneApproved(order, milestone);

        // Only auto-complete order when ALL milestones are approved AND 100% of order escrow has been released
        boolean allApproved = !all.isEmpty() && all.stream().allMatch(m -> "approved".equals(m.getStatus()));
        boolean fullOrderReleased = delta.cumulativeReleasedMinor() == order.getAmountTotal();
        if (allApproved && fullOrderReleased && order.getStatus() != Order.OrderStatus.RELEASED) {
            Order.OrderStatus prev = order.getStatus();
            LocalDateTime now = LocalDateTime.now();
            order.setStatus(Order.OrderStatus.RELEASED);
            order.setConfirmedAt(now);
            order.setReleasedAt(now);
            order.setAutoReleaseAt(null);
            orderRepository.save(order);
            recordTransition(order, prev, Order.OrderStatus.RELEASED, OrderStateMachine.ActorType.SYSTEM, null,
                    "All milestones completed and 100% escrow released");
            emailService.sendOrderCompleted(order);
        }

        return getOrder(buyer, orderId);
    }

    @Transactional
    public OrderResponse requestMilestoneRevision(User buyer, Long orderId, Long milestoneId, RequestRevisionRequest req) {
        lockTimeoutService.applyLockTimeout();
        Order order = orderRepository.findByIdForUpdate(orderId)
                .orElseThrow(() -> new ResourceNotFoundException("Order", orderId));

        if (!order.getBuyer().getId().equals(buyer.getId())) {
            throw new BusinessException("FORBIDDEN", "Only the buyer can request milestone revisions");
        }

        OrderMilestone milestone = milestoneRepository.findByIdForUpdate(milestoneId)
                .orElseThrow(() -> new ResourceNotFoundException("Milestone", milestoneId));

        if (!milestone.getOrder().getId().equals(orderId)) {
            throw new BusinessException("INVALID_OPERATION", "Milestone does not belong to this order");
        }
        if (!"delivered".equals(milestone.getStatus())) {
            throw new BusinessException("INVALID_STATE",
                    "Milestone revisions can only be requested from 'delivered' status (current: " + milestone.getStatus() + ")");
        }

        milestone.setStatus("revision_requested");
        milestone.setRevisionNotes(req.getNotes());
        milestone.setRevisionRequestedAt(LocalDateTime.now());
        milestoneRepository.save(milestone);

        recordTransition(order, order.getStatus(), order.getStatus(), OrderStateMachine.ActorType.BUYER, buyer,
                "Milestone #" + milestone.getMilestoneIndex() + " revision requested: " + req.getNotes());

        notificationService.send(order.getSeller(), "order", "Milestone Revision Requested",
                "Client requested revision on milestone #" + milestone.getMilestoneIndex() + ": " + req.getNotes(),
                "/orders/" + order.getId());

        emailService.sendMilestoneRevisionRequested(order, milestone, req.getNotes());

        return getOrder(buyer, orderId);
    }

    @Transactional
    public OrderResponse cancelOrder(User user, Long orderId) {
        lockTimeoutService.applyLockTimeout();
        Order order = orderRepository.findByIdForUpdate(orderId)
                .orElseThrow(() -> new ResourceNotFoundException("Order", orderId));

        boolean isBuyer = order.getBuyer().getId().equals(user.getId());
        boolean isSeller = order.getSeller().getId().equals(user.getId());
        boolean isAdmin = Boolean.TRUE.equals(user.getIsAdmin());
        if (!isBuyer && !isSeller && !isAdmin) {
            throw new BusinessException("FORBIDDEN", "You cannot cancel this order");
        }

        OrderStateMachine.ActorType actorType = isBuyer
                ? OrderStateMachine.ActorType.BUYER
                : (isSeller ? OrderStateMachine.ActorType.SELLER : OrderStateMachine.ActorType.ADMIN);
        Order.OrderStatus prev = orderStateMachine.requireTransition(order, Order.OrderStatus.CANCELLED, actorType);

        if (prev == Order.OrderStatus.PENDING_PAYMENT) {
            order.setRefundStatus(Order.RefundStatus.NONE);
            order.setPaymentExpiresAt(null);
            order.setAutoReleaseAt(null);
            order.setStatus(Order.OrderStatus.CANCELLED);
            orderRepository.save(order);
            recordTransition(order, prev, Order.OrderStatus.CANCELLED, actorType, user, "Unpaid order cancelled");
            lockReleaseService.releaseLinkedLocks(order);
            return getOrder(user, orderId);
        }

        if (order.getReleasedMilestoneAmount() != null && order.getReleasedMilestoneAmount() > 0L) {
            throw new BusinessException("MILESTONES_PARTIALLY_RELEASED",
                    "Cannot cancel order after milestone funds have been released; open a dispute to settle remaining escrow");
        }

        long remainingRefund = Math.max(0L, order.getAmountTotal() - (order.getCumulativeRefundedAmount() != null ? order.getCumulativeRefundedAmount() : 0L));
        if (remainingRefund > 0L) {
            int rateBps = order.getPlatformFeeRateBps() != null ? order.getPlatformFeeRateBps() : MoneyMath.percentToBps(platformFeePercent);
            MoneyMath.RefundFeeReversal rev = MoneyMath.computeCumulativeRefundDelta(
                    order.getAmountTotal(),
                    rateBps,
                    order.getPlatformFeeAmount(),
                    order.getCumulativeRefundedAmount() != null ? order.getCumulativeRefundedAmount() : 0L,
                    remainingRefund,
                    order.getFeeReversedAmount() != null ? order.getFeeReversedAmount() : 0L);
            order.setCumulativeRefundedAmount(rev.cumulativeRefundMinor());
            order.setFeeReversedAmount(rev.totalFeeReversedMinor());
        }
        order.setRefundStatus(Order.RefundStatus.PENDING_STRIPE_REFUND);
        order.setAutoReleaseAt(null);
        order.setStatus(Order.OrderStatus.CANCELLED);
        orderRepository.save(order);
        recordTransition(order, prev, Order.OrderStatus.CANCELLED, actorType, user, "Order cancelled");

        ledgerService.recordRefund(order, order.getAmountTotal(), "order:" + order.getId() + ":refund:full");

        return getOrder(user, orderId);
    }

    @Transactional
    public OrderResponse adminOrderAction(User admin, Long orderId, String action, String reason) {
        if (admin == null || !Boolean.TRUE.equals(admin.getIsAdmin())) {
            throw new BusinessException("FORBIDDEN", "Only platform administrators can perform this action");
        }
        if (reason == null || reason.isBlank()) {
            throw new BusinessException("REASON_REQUIRED", "Admin action requires a non-blank reason");
        }
        String trimmedReason = reason.trim();

        lockTimeoutService.applyLockTimeout();
        Order order = orderRepository.findByIdForUpdate(orderId)
                .orElseThrow(() -> new ResourceNotFoundException("Order", orderId));

        switch (action != null ? action : "") {
            case "complete" -> {
                Order.OrderStatus prev = orderStateMachine.requireTransition(
                        order, Order.OrderStatus.RELEASED, OrderStateMachine.ActorType.ADMIN);
                if (prev == Order.OrderStatus.DISPUTED) {
                    throw new BusinessException("INVALID_STATE",
                            "Disputed orders must be resolved through the dispute resolution workflow");
                }
                LocalDateTime now = LocalDateTime.now();
                order.setConfirmedAt(now);
                order.setReleasedAt(now);
                order.setAutoReleaseAt(null);
                order.setStatus(Order.OrderStatus.RELEASED);
                orderRepository.save(order);
                recordTransition(order, prev, Order.OrderStatus.RELEASED,
                        OrderStateMachine.ActorType.ADMIN, admin, trimmedReason);

                List<OrderMilestone> milestones = milestoneRepository.findByOrderIdForUpdateOrderByMilestoneIndexAsc(orderId);
                for (OrderMilestone m : milestones) {
                    if (!"approved".equals(m.getStatus())) {
                        m.setStatus("approved");
                        m.setApprovedAt(now);
                        milestoneRepository.save(m);
                    }
                }
                ledgerService.recordOrderCompletion(order);
            }
            case "cancel" -> {
                Order.OrderStatus prev = orderStateMachine.requireTransition(
                        order, Order.OrderStatus.CANCELLED, OrderStateMachine.ActorType.ADMIN);
                if (prev == Order.OrderStatus.PENDING_PAYMENT) {
                    order.setRefundStatus(Order.RefundStatus.NONE);
                    order.setPaymentExpiresAt(null);
                    order.setAutoReleaseAt(null);
                    order.setStatus(Order.OrderStatus.CANCELLED);
                    orderRepository.save(order);
                    recordTransition(order, prev, Order.OrderStatus.CANCELLED,
                            OrderStateMachine.ActorType.ADMIN, admin, trimmedReason);
                    lockReleaseService.releaseLinkedLocks(order);
                } else {
                    if (order.getReleasedMilestoneAmount() != null && order.getReleasedMilestoneAmount() > 0L) {
                        throw new BusinessException("MILESTONES_PARTIALLY_RELEASED",
                                "Cannot cancel order with partially released milestones; settle via dispute resolution");
                    }
                    applyFullRefundSnapshot(order);
                    order.setRefundStatus(Order.RefundStatus.PENDING_STRIPE_REFUND);
                    order.setAutoReleaseAt(null);
                    order.setStatus(Order.OrderStatus.CANCELLED);
                    orderRepository.save(order);
                    recordTransition(order, prev, Order.OrderStatus.CANCELLED,
                            OrderStateMachine.ActorType.ADMIN, admin, trimmedReason);
                    lockReleaseService.releaseLinkedLocks(order);
                    ledgerService.recordRefund(order, order.getAmountTotal(),
                            "order:" + order.getId() + ":refund:admin:cancel");
                }
                notificationService.send(order.getBuyer(), "order", "Order Cancelled by Admin",
                        "Order #" + order.getOrderNumber() + " was cancelled by an administrator. Reason: " + trimmedReason,
                        "/orders/" + order.getId());
                notificationService.send(order.getSeller(), "order", "Order Cancelled by Admin",
                        "Order #" + order.getOrderNumber() + " was cancelled. Reason: " + trimmedReason,
                        "/orders/" + order.getId());
            }
            case "force_refund" -> {
                Order.OrderStatus prev = orderStateMachine.requireTransition(
                        order, Order.OrderStatus.REFUNDED, OrderStateMachine.ActorType.ADMIN);
                if (order.getReleasedMilestoneAmount() != null && order.getReleasedMilestoneAmount() > 0L) {
                    throw new BusinessException("MILESTONES_PARTIALLY_RELEASED",
                            "Cannot force full refund after milestone funds have been released; settle via dispute resolution");
                }
                if (prev == Order.OrderStatus.DISPUTED) {
                    disputeRepository.findByOrderIdForUpdate(orderId).ifPresent(dispute -> {
                        dispute.setStatus("resolved_refund");
                        dispute.setStage("RESOLVED");
                        dispute.setRefundAmount(order.getAmountTotal());
                        dispute.setReleaseAmount(0L);
                        dispute.setResolvedAt(LocalDateTime.now());
                        dispute.setResolvedByAdmin(admin);
                        disputeRepository.save(dispute);
                    });
                }
                applyFullRefundSnapshot(order);
                order.setRefundStatus(Order.RefundStatus.PENDING_STRIPE_REFUND);
                order.setAutoReleaseAt(null);
                order.setStatus(Order.OrderStatus.REFUNDED);
                orderRepository.save(order);
                recordTransition(order, prev, Order.OrderStatus.REFUNDED,
                        OrderStateMachine.ActorType.ADMIN, admin, trimmedReason);
                ledgerService.recordRefund(order, order.getAmountTotal(),
                        "order:" + order.getId() + ":refund:admin");
                notificationService.send(order.getBuyer(), "payment", "Refund Initiated",
                        "A refund has been initiated for order #" + order.getOrderNumber() + ".",
                        "/orders/" + order.getId());
            }
            default -> throw new BusinessException("UNKNOWN_ACTION", "Unknown admin action: " + action);
        }

        return getOrder(admin, orderId);
    }

    private void applyFullRefundSnapshot(Order order) {
        long alreadyRefunded = order.getCumulativeRefundedAmount() != null ? order.getCumulativeRefundedAmount() : 0L;
        long remainingRefund = Math.max(0L, order.getAmountTotal() - alreadyRefunded);
        if (remainingRefund > 0L) {
            int rateBps = order.getPlatformFeeRateBps() != null
                    ? order.getPlatformFeeRateBps()
                    : MoneyMath.percentToBps(platformFeePercent);
            MoneyMath.RefundFeeReversal rev = MoneyMath.computeCumulativeRefundDelta(
                    order.getAmountTotal(),
                    rateBps,
                    order.getPlatformFeeAmount(),
                    alreadyRefunded,
                    remainingRefund,
                    order.getFeeReversedAmount() != null ? order.getFeeReversedAmount() : 0L);
            order.setCumulativeRefundedAmount(rev.cumulativeRefundMinor());
            order.setFeeReversedAmount(rev.totalFeeReversedMinor());
        }
    }

    private void recordTransition(
            Order order,
            Order.OrderStatus from,
            Order.OrderStatus to,
            OrderStateMachine.ActorType actorType,
            User by,
            String reason) {
        transitionRepository.save(OrderStatusTransition.builder()
                .order(order)
                .fromStatus(from != null ? from.name().toLowerCase() : null)
                .toStatus(to != null ? to.name().toLowerCase() : null)
                .triggeredBy(by)
                .actor(orderStateMachine.formatActor(actorType, by))
                .reason(reason)
                .build());
    }
}
