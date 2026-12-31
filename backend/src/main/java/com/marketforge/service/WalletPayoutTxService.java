package com.marketforge.service;

import com.marketforge.dto.request.CreatePayoutRequest;
import com.marketforge.dto.response.PayoutRequestResponse;
import com.marketforge.dto.response.WalletResponse;
import com.marketforge.dto.response.WalletTransactionResponse;
import com.marketforge.entity.Order;
import com.marketforge.entity.OrderMilestone;
import com.marketforge.entity.PayoutRequest;
import com.marketforge.entity.SellerProfile;
import com.marketforge.entity.User;
import com.marketforge.exception.BusinessException;
import com.marketforge.exception.ResourceNotFoundException;
import com.marketforge.money.MoneyMath;
import com.marketforge.repository.*;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Pageable;
import org.springframework.data.domain.Sort;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.UUID;

/**
 * Short-lived database transaction boundaries for seller payouts and Stripe Connect account updates.
 * Acquires pessimistic row locks only around balance checks and state writes, never across Stripe API calls.
 */
@Slf4j
@Component
@RequiredArgsConstructor
public class WalletPayoutTxService {

    private final OrderRepository orderRepository;
    private final OrderMilestoneRepository milestoneRepository;
    private final PayoutRequestRepository payoutRequestRepository;
    private final SellerProfileRepository sellerProfileRepository;
    private final UserRepository userRepository;
    private final LedgerService ledgerService;
    private final LockTimeoutService lockTimeoutService;

    public record PayoutReservation(
            Long payoutId,
            Long userId,
            long amountMinor,
            String currency,
            String payoutMethod,
            String destinationDetails,
            String stripeAccountId
    ) {}

    @Transactional
    public PayoutReservation reservePayout(User user, CreatePayoutRequest req, boolean requireStripeAccount) {
        lockTimeoutService.applyLockTimeout();

        // Serialize concurrent payout requests for this seller using a fixed lock order: User -> SellerProfile
        User managedUser = userRepository.findByIdForUpdate(user.getId())
                .orElseThrow(() -> new ResourceNotFoundException("User", user.getId()));
        SellerProfile sp = sellerProfileRepository.findByUserIdForUpdate(user.getId()).orElse(null);

        String method = req.getPayoutMethod().toUpperCase();
        String stripeAccountId = sp != null ? sp.getStripeAccountId() : null;
        if ("STRIPE_CONNECT".equals(method) && requireStripeAccount
                && (stripeAccountId == null || stripeAccountId.isBlank())) {
            throw new BusinessException("STRIPE_NOT_CONNECTED",
                    "Please connect your Stripe Express payout account before requesting a payout.");
        }

        Long earnedCents = orderRepository.sumEarnedBySellerId(user.getId());
        Long activeApprovedMilestones = milestoneRepository.sumApprovedMilestonesPayoutForActiveOrders(user.getId());
        long totalEarnedCents = Math.addExact(
                earnedCents != null ? earnedCents : 0L,
                activeApprovedMilestones != null ? activeApprovedMilestones : 0L);
        Long totalWithdrawnCents = payoutRequestRepository.sumTotalWithdrawnByUserId(user.getId());
        long availableCents = Math.max(0L, totalEarnedCents - (totalWithdrawnCents != null ? totalWithdrawnCents : 0L));

        long requestedCents = req.getAmount();
        String currency = MoneyMath.normalizeAndValidateUsd(req.getCurrency());
        if (requestedCents > availableCents) {
            throw new BusinessException("INSUFFICIENT_FUNDS",
                    "Requested withdrawal of $" + MoneyMath.formatMinorUnitsAsUsdString(requestedCents)
                            + " exceeds your available balance of $" + MoneyMath.formatMinorUnitsAsUsdString(availableCents));
        }

        String destination = req.getDestinationDetails();
        if (destination == null || destination.isBlank()) {
            destination = "STRIPE_CONNECT".equals(method)
                    ? "Direct Instant Deposit (Stripe Express " + (stripeAccountId != null ? stripeAccountId : "") + ")"
                    : "Direct Bank Wire ACH";
        }

        PayoutRequest payout = PayoutRequest.builder()
                .user(managedUser)
                .amount(requestedCents)
                .currency(currency)
                .payoutMethod(method)
                .destinationDetails(destination.trim())
                .status("PROCESSING")
                .idempotencyKey("payout:" + user.getId() + ":" + UUID.randomUUID())
                .build();
        payout = payoutRequestRepository.save(payout);

        return new PayoutReservation(
                payout.getId(),
                managedUser.getId(),
                requestedCents,
                currency,
                method,
                payout.getDestinationDetails(),
                stripeAccountId
        );
    }

    @Transactional
    public PayoutRequest completePayout(Long payoutId, String transferId) {
        lockTimeoutService.applyLockTimeout();
        PayoutRequest payout = payoutRequestRepository.findById(payoutId)
                .orElseThrow(() -> new ResourceNotFoundException("PayoutRequest", payoutId));
        payout.setStatus("COMPLETED");
        payout.setTransactionReference(transferId);
        payout.setProcessedAt(LocalDateTime.now());
        payout.setFailureReason(null);
        payout = payoutRequestRepository.save(payout);
        ledgerService.recordPayoutSettlement(payout);
        return payout;
    }

    @Transactional
    public void failPayout(Long payoutId, String reason) {
        lockTimeoutService.applyLockTimeout();
        PayoutRequest payout = payoutRequestRepository.findById(payoutId).orElse(null);
        if (payout == null || "COMPLETED".equals(payout.getStatus())) {
            return;
        }
        payout.setStatus("FAILED");
        payout.setFailureReason(reason != null ? reason.substring(0, Math.min(reason.length(), 500)) : "Transfer failed");
        payoutRequestRepository.save(payout);
    }

    @Transactional(readOnly = true)
    public String getStripeAccountId(Long userId) {
        return sellerProfileRepository.findByUserId(userId)
                .map(SellerProfile::getStripeAccountId)
                .orElse(null);
    }

    @Transactional
    public SellerProfile saveStripeAccount(User user, String stripeAccountId, String onboardingStatus) {
        lockTimeoutService.applyLockTimeout();
        SellerProfile sp = sellerProfileRepository.findByUserIdForUpdate(user.getId()).orElse(null);
        if (sp == null) {
            User managedUser = userRepository.findById(user.getId())
                    .orElseThrow(() -> new ResourceNotFoundException("User", user.getId()));
            sp = SellerProfile.builder()
                    .user(managedUser)
                    .displayName(managedUser.getName())
                    .onboardingStatus(onboardingStatus)
                    .build();
        }
        sp.setStripeAccountId(stripeAccountId);
        sp.setOnboardingStatus(onboardingStatus);
        return sellerProfileRepository.save(sp);
    }

    @Transactional(readOnly = true)
    public WalletResponse buildWalletResponse(User user) {
        Long sellerEscrowCents = orderRepository.sumEscrowBySellerId(user.getId());
        Long sellerEarnedCents = orderRepository.sumEarnedBySellerId(user.getId());
        Long activeApprovedMilestones = milestoneRepository.sumApprovedMilestonesPayoutForActiveOrders(user.getId());
        Long totalWithdrawnCents = payoutRequestRepository.sumTotalWithdrawnByUserId(user.getId());
        Long buyerSpentCents = orderRepository.sumSpentByBuyerId(user.getId());
        Long buyerEscrowCents = orderRepository.sumEscrowByBuyerId(user.getId());

        long totalEarnedCents = (sellerEarnedCents != null ? sellerEarnedCents : 0) +
                                (activeApprovedMilestones != null ? activeApprovedMilestones : 0);
        long availableCents = Math.max(0, totalEarnedCents - (totalWithdrawnCents != null ? totalWithdrawnCents : 0));
        long pendingClearanceCents = 0;

        SellerProfile sp = sellerProfileRepository.findByUserId(user.getId()).orElse(null);
        boolean stripeConnected = sp != null && sp.getStripeAccountId() != null && !sp.getStripeAccountId().isBlank();
        String stripeAccountId = sp != null ? sp.getStripeAccountId() : null;

        List<PayoutRequest> payoutRequests = payoutRequestRepository.findByUserIdOrderByCreatedAtDesc(user.getId());
        List<PayoutRequestResponse> payoutResponses = payoutRequests.stream().map(PayoutRequestResponse::from).toList();

        List<WalletTransactionResponse> transactions = new ArrayList<>();

        Pageable pageable = PageRequest.of(0, 50, Sort.by("createdAt").descending());
        Page<Order> sellerOrders = orderRepository.findBySellerId(user.getId(), pageable);
        for (Order o : sellerOrders.getContent()) {
            boolean isCompleted = o.getStatus() == Order.OrderStatus.RELEASED ||
                                  o.getStatus() == Order.OrderStatus.PAID_OUT;
            boolean isInEscrow = o.getStatus() == Order.OrderStatus.IN_PROGRESS ||
                                 o.getStatus() == Order.OrderStatus.DELIVERED ||
                                 o.getStatus() == Order.OrderStatus.REVISION_REQUESTED;

            if (isCompleted) {
                transactions.add(WalletTransactionResponse.builder()
                        .id("TXN-" + o.getOrderNumber() + "-EARN")
                        .type("ESCROW_RELEASE")
                        .title("Earnings Released: " + (o.getListing() != null ? o.getListing().getTitle() : "Custom Order"))
                        .amount(o.getSellerPayoutAmount() != null ? o.getSellerPayoutAmount() : 0L)
                        .status("COMPLETED")
                        .orderNumber(o.getOrderNumber())
                        .orderId(o.getId())
                        .date(o.getReleasedAt() != null ? o.getReleasedAt() : o.getUpdatedAt())
                        .build());
            } else if (isInEscrow) {
                transactions.add(WalletTransactionResponse.builder()
                        .id("TXN-" + o.getOrderNumber() + "-ESCROW")
                        .type("HELD_IN_ESCROW")
                        .title("Active Escrow: " + (o.getListing() != null ? o.getListing().getTitle() : "Custom Order"))
                        .amount(o.getSellerPayoutAmount() != null ? o.getSellerPayoutAmount() : 0L)
                        .status("HELD_IN_ESCROW")
                        .orderNumber(o.getOrderNumber())
                        .orderId(o.getId())
                        .date(o.getCreatedAt())
                        .build());
            }
        }

        List<OrderMilestone> approvedMilestones = milestoneRepository.findApprovedMilestonesForActiveOrders(user.getId());
        for (OrderMilestone m : approvedMilestones) {
            transactions.add(WalletTransactionResponse.builder()
                    .id("MS-" + m.getId() + "-EARN")
                    .type("MILESTONE_RELEASE")
                    .title("Milestone #" + m.getMilestoneIndex() + " Released: " + m.getTitle())
                    .amount(m.getSellerPayoutAmount() != null ? m.getSellerPayoutAmount() : 0L)
                    .status("COMPLETED")
                    .orderNumber(m.getOrder().getOrderNumber())
                    .orderId(m.getOrder().getId())
                    .date(m.getApprovedAt() != null ? m.getApprovedAt() : m.getUpdatedAt())
                    .build());
        }

        Page<Order> buyerOrders = orderRepository.findByBuyerId(user.getId(), pageable);
        for (Order o : buyerOrders.getContent()) {
            if (o.getStatus() == Order.OrderStatus.PENDING_PAYMENT
                    || o.getStatus() == Order.OrderStatus.FAILED
                    || (o.getStatus() == Order.OrderStatus.CANCELLED
                        && (o.getRefundStatus() == null || o.getRefundStatus() == Order.RefundStatus.NONE))) {
                continue;
            }
            transactions.add(WalletTransactionResponse.builder()
                    .id("TXN-" + o.getOrderNumber() + "-PAY")
                    .type("ESCROW_CAPTURE")
                    .title("Escrow Funded: " + (o.getListing() != null ? o.getListing().getTitle() : "Custom Order"))
                    .amount(o.getAmountTotal() != null ? -o.getAmountTotal() : 0L)
                    .status(o.getStatus() != null ? o.getStatus().name() : "PAID")
                    .orderNumber(o.getOrderNumber())
                    .orderId(o.getId())
                    .date(o.getCreatedAt())
                    .build());
        }

        for (PayoutRequest p : payoutRequests) {
            transactions.add(WalletTransactionResponse.builder()
                    .id("PAYOUT-" + p.getId())
                    .type("WITHDRAWAL")
                    .title("Payout Withdrawal (" + p.getPayoutMethod().replace('_', ' ') + ")")
                    .amount(p.getAmount() != null ? -p.getAmount() : 0L)
                    .status(p.getStatus())
                    .orderNumber(p.getTransactionReference())
                    .date(p.getCreatedAt())
                    .build());
        }

        transactions.sort(Comparator.comparing(WalletTransactionResponse::getDate, Comparator.nullsLast(Comparator.reverseOrder())));

        return WalletResponse.builder()
                .availableBalance(availableCents)
                .pendingClearance(pendingClearanceCents)
                .inEscrow((sellerEscrowCents != null ? sellerEscrowCents : 0L) + (buyerEscrowCents != null ? buyerEscrowCents : 0L))
                .lifetimeEarnings(sellerEarnedCents != null ? sellerEarnedCents : 0L)
                .totalWithdrawn(totalWithdrawnCents != null ? totalWithdrawnCents : 0L)
                .totalSpent(buyerSpentCents != null ? buyerSpentCents : 0L)
                .currency(MoneyMath.LAUNCH_CURRENCY)
                .stripeConnected(stripeConnected)
                .stripeAccountId(stripeAccountId)
                .defaultPayoutMethod("STRIPE_CONNECT")
                .transactions(transactions)
                .payoutRequests(payoutResponses)
                .build();
    }
}
