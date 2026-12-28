package com.marketforge.service;

import com.marketforge.dto.request.CreatePayoutRequest;
import com.marketforge.dto.response.InvoiceResponse;
import com.marketforge.dto.response.PayoutRequestResponse;
import com.marketforge.dto.response.WalletResponse;
import com.marketforge.dto.response.WalletTransactionResponse;
import com.marketforge.entity.Order;
import com.marketforge.entity.OrderMilestone;
import com.marketforge.entity.PayoutRequest;
import com.marketforge.entity.SellerProfile;
import com.marketforge.entity.User;
import com.marketforge.exception.BusinessException;
import com.marketforge.exception.PaymentGatewayException;
import com.marketforge.exception.ResourceNotFoundException;
import com.marketforge.money.MoneyMath;
import com.marketforge.repository.OrderMilestoneRepository;
import com.marketforge.repository.OrderRepository;
import com.marketforge.repository.PayoutRequestRepository;
import com.marketforge.repository.SellerProfileRepository;
import com.stripe.exception.StripeException;
import com.stripe.model.Account;
import com.stripe.model.AccountLink;
import com.stripe.model.Transfer;
import com.stripe.net.RequestOptions;
import com.stripe.param.AccountCreateParams;
import com.stripe.param.AccountLinkCreateParams;
import com.stripe.param.TransferCreateParams;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Pageable;
import org.springframework.data.domain.Sort;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.Map;
import java.util.UUID;

@Service
@RequiredArgsConstructor
@Slf4j
public class WalletService {

    private final OrderRepository orderRepository;
    private final OrderMilestoneRepository milestoneRepository;
    private final PayoutRequestRepository payoutRequestRepository;
    private final SellerProfileRepository sellerProfileRepository;
    private final WalletPayoutTxService walletPayoutTxService;
    private final NotificationService notificationService;
    private final EmailService emailService;

    @org.springframework.beans.factory.annotation.Autowired(required = false)
    private com.marketforge.config.FeatureFlagsProperties featureFlags;

    @org.springframework.beans.factory.annotation.Autowired(required = false)
    private PlatformControlService platformControlService;

    @Value("${stripe.api-key:sk_test_placeholder}")
    private String stripeApiKey;

    @Value("${marketforge.payments.mock-enabled:false}")
    private boolean mockPaymentsEnabled;

    @Value("${storage.base-url:http://localhost:8080}")
    private String baseUrl;

    @Value("${app.cors.allowed-origins:http://localhost:5173}")
    private String allowedOrigins;

    public WalletResponse getWallet(User user) {
        return walletPayoutTxService.buildWalletResponse(user);
    }

    public WalletResponse requestPayout(User user, CreatePayoutRequest req) {
        if (platformControlService != null) {
            platformControlService.requirePaymentsNotPaused();
        }
        String method = req.getPayoutMethod().toUpperCase();
        boolean hasStripeKey = hasConfiguredStripeKey();
        if (!hasStripeKey && !mockPaymentsEnabled) {
            throw new PaymentGatewayException("STRIPE_NOT_CONFIGURED",
                    "Stripe API key is not configured and mock payments are disabled");
        }
        boolean nonStripeEnabled = featureFlags != null && featureFlags.isNonStripePayoutsEnabled();
        if (!"STRIPE_CONNECT".equals(method) && !nonStripeEnabled) {
            throw new BusinessException("UNSUPPORTED_PAYOUT_METHOD",
                    "External payout method " + method + " is not enabled; use STRIPE_CONNECT.");
        }

        // Phase 1: short TX reserves funds & acquires/releases SellerProfile row lock BEFORE Stripe network I/O
        WalletPayoutTxService.PayoutReservation reservation =
                walletPayoutTxService.reservePayout(user, req, hasStripeKey);

        String transferId;
        if ("STRIPE_CONNECT".equals(method) && hasStripeKey) {
            try {
                TransferCreateParams params = TransferCreateParams.builder()
                        .setAmount(reservation.amountMinor())
                        .setCurrency(reservation.currency())
                        .setDestination(reservation.stripeAccountId())
                        .setTransferGroup("payout_" + reservation.payoutId())
                        .putMetadata("payout_id", String.valueOf(reservation.payoutId()))
                        .putMetadata("seller_id", String.valueOf(user.getId()))
                        .build();
                RequestOptions requestOptions = RequestOptions.builder()
                        .setApiKey(stripeApiKey)
                        .setIdempotencyKey("transfer:payout:" + reservation.payoutId())
                        .build();
                Transfer transfer = Transfer.create(params, requestOptions);
                transferId = transfer.getId();
            } catch (Exception ex) {
                log.error("Stripe Transfer.create failed for payoutId={} sellerId={}: {}",
                        reservation.payoutId(), user.getId(), ex.getMessage(), ex);
                walletPayoutTxService.failPayout(reservation.payoutId(), ex.getMessage());
                throw new PaymentGatewayException("STRIPE_TRANSFER_FAILED",
                        "Failed to process Stripe Connect payout: " + ex.getMessage(), ex);
            }
        } else {
            transferId = "tr_mf_" + UUID.randomUUID().toString().substring(0, 12);
        }

        // Phase 2: settle payout & post balanced ledger entry in a short TX
        PayoutRequest payout = walletPayoutTxService.completePayout(reservation.payoutId(), transferId);

        notificationService.send(user, "wallet", "Payout Processed Successfully",
                "Your withdrawal request for $" + MoneyMath.formatMinorUnitsAsUsdString(reservation.amountMinor())
                        + " has been sent to " + reservation.destinationDetails() + " (Ref: " + transferId + ").",
                "/wallet");

        emailService.sendPayoutCompleted(user, payout);

        return getWallet(user);
    }

    public WalletResponse connectStripe(User user, String accountId) {
        boolean hasStripeKey = hasConfiguredStripeKey();
        if (!hasStripeKey && !mockPaymentsEnabled) {
            throw new PaymentGatewayException("STRIPE_NOT_CONFIGURED",
                    "Stripe API key is not configured and mock payments are disabled");
        }

        String resolvedAccountId = (accountId != null && !accountId.isBlank())
                ? accountId.trim()
                : walletPayoutTxService.getStripeAccountId(user.getId());

        if (hasStripeKey) {
            if (resolvedAccountId == null || resolvedAccountId.isBlank()) {
                throw new BusinessException("INVALID_STRIPE_ACCOUNT", "Stripe connected account ID is required");
            }
            try {
                RequestOptions opts = RequestOptions.builder().setApiKey(stripeApiKey).build();
                Account acct = Account.retrieve(resolvedAccountId, opts);
                if (acct.getCountry() != null && !"US".equalsIgnoreCase(acct.getCountry())) {
                    throw new BusinessException("UNSUPPORTED_COUNTRY",
                            "Only US Stripe Connect Express accounts are supported at launch.");
                }
                String status = Boolean.TRUE.equals(acct.getPayoutsEnabled()) ? "active" : "pending";
                walletPayoutTxService.saveStripeAccount(user, acct.getId(), status);
                resolvedAccountId = acct.getId();
            } catch (BusinessException ex) {
                throw ex;
            } catch (StripeException ex) {
                throw new PaymentGatewayException("STRIPE_ACCOUNT_VERIFY_FAILED",
                        "Unable to verify Stripe Connect account: " + ex.getMessage(), ex);
            }
        } else {
            if (resolvedAccountId == null || resolvedAccountId.isBlank()) {
                resolvedAccountId = "acct_mf_express_" + UUID.randomUUID().toString().substring(0, 8);
            }
            walletPayoutTxService.saveStripeAccount(user, resolvedAccountId, "active");
        }

        notificationService.send(user, "wallet", "Stripe Connect Onboarded",
                "Your Stripe Express payout account (" + resolvedAccountId + ") has been connected to MarketForge.",
                "/wallet");

        return getWallet(user);
    }

    public Map<String, Object> createStripeConnectAccountLink(User user) {
        boolean hasStripeKey = hasConfiguredStripeKey();
        if (!hasStripeKey && !mockPaymentsEnabled) {
            throw new PaymentGatewayException("STRIPE_NOT_CONFIGURED",
                    "Stripe API key is not configured and mock payments are disabled");
        }

        String accountId = walletPayoutTxService.getStripeAccountId(user.getId());
        if (!hasStripeKey) {
            if (accountId == null || accountId.isBlank()) {
                accountId = "acct_mf_express_" + UUID.randomUUID().toString().substring(0, 8);
                walletPayoutTxService.saveStripeAccount(user, accountId, "active");
            }
            String onboardUrl = "https://connect.stripe.com/express/oauth/authorize?client_id=ca_marketforge_mock&state=" +
                    user.getId() + "&stripe_user[email]=" + user.getEmail();
            return Map.of(
                    "accountId", accountId,
                    "url", onboardUrl,
                    "status", "active"
            );
        }

        try {
            RequestOptions opts = RequestOptions.builder().setApiKey(stripeApiKey).build();
            String onboardingStatus = "pending";
            if (accountId == null || accountId.isBlank()) {
                AccountCreateParams createParams = AccountCreateParams.builder()
                        .setType(AccountCreateParams.Type.EXPRESS)
                        .setCountry("US")
                        .setEmail(user.getEmail())
                        .setCapabilities(AccountCreateParams.Capabilities.builder()
                                .setCardPayments(AccountCreateParams.Capabilities.CardPayments.builder().setRequested(true).build())
                                .setTransfers(AccountCreateParams.Capabilities.Transfers.builder().setRequested(true).build())
                                .build())
                        .putMetadata("user_id", String.valueOf(user.getId()))
                        .build();
                Account acct = Account.create(createParams, opts);
                accountId = acct.getId();
                onboardingStatus = Boolean.TRUE.equals(acct.getPayoutsEnabled()) ? "active" : "pending";
                walletPayoutTxService.saveStripeAccount(user, accountId, onboardingStatus);
            } else {
                Account acct = Account.retrieve(accountId, opts);
                onboardingStatus = Boolean.TRUE.equals(acct.getPayoutsEnabled()) ? "active" : "pending";
                walletPayoutTxService.saveStripeAccount(user, accountId, onboardingStatus);
            }

            String frontendOrigin = resolveFrontendOrigin();
            AccountLinkCreateParams linkParams = AccountLinkCreateParams.builder()
                    .setAccount(accountId)
                    .setRefreshUrl(frontendOrigin + "/wallet?stripe_refresh=true")
                    .setReturnUrl(frontendOrigin + "/wallet?stripe_return=true")
                    .setType(AccountLinkCreateParams.Type.ACCOUNT_ONBOARDING)
                    .build();
            AccountLink link = AccountLink.create(linkParams, opts);

            return Map.of(
                    "accountId", accountId,
                    "url", link.getUrl(),
                    "status", onboardingStatus
            );
        } catch (StripeException ex) {
            throw new PaymentGatewayException("STRIPE_ONBOARDING_FAILED",
                    "Failed to create Stripe Connect onboarding link: " + ex.getMessage(), ex);
        }
    }

    private boolean hasConfiguredStripeKey() {
        return stripeApiKey != null && !stripeApiKey.isBlank() && !stripeApiKey.contains("placeholder");
    }

    private String resolveFrontendOrigin() {
        if (allowedOrigins != null && !allowedOrigins.isBlank()) {
            return allowedOrigins.split(",")[0].trim();
        }
        return baseUrl != null ? baseUrl : "http://localhost:5173";
    }

    @Transactional(readOnly = true)
    public InvoiceResponse getOrderInvoice(User user, Long orderId) {
        Order order = orderRepository.findById(orderId)
                .orElseThrow(() -> new ResourceNotFoundException("Order", orderId));

        if (!order.getBuyer().getId().equals(user.getId()) &&
            !order.getSeller().getId().equals(user.getId()) &&
            !Boolean.TRUE.equals(user.getIsAdmin())) {
            throw new BusinessException("FORBIDDEN", "You do not have access to this invoice");
        }

        String sellerDisplay = order.getSeller().getName();
        if (order.getSeller().getSellerProfile() != null && order.getSeller().getSellerProfile().getDisplayName() != null) {
            sellerDisplay = order.getSeller().getSellerProfile().getDisplayName();
        }

        String title = order.getListing() != null ? order.getListing().getTitle() : "Custom Contract Project Delivery";

        return InvoiceResponse.builder()
                .invoiceNumber("INV-2026-" + order.getOrderNumber())
                .orderNumber(order.getOrderNumber())
                .orderId(order.getId())
                .issueDate(order.getConfirmedAt() != null ? order.getConfirmedAt() : order.getCreatedAt())
                .currency(order.getCurrency() != null ? order.getCurrency().toUpperCase() : "USD")
                .buyerName(order.getBuyer().getName())
                .buyerEmail(order.getBuyer().getEmail())
                .sellerName(order.getSeller().getName())
                .sellerDisplayName(sellerDisplay)
                .sellerEmail(order.getSeller().getEmail())
                .serviceTitle(title)
                .subtotal(order.getAmountTotal() != null ? order.getAmountTotal() : 0L)
                .platformFee(order.getPlatformFeeAmount() != null ? order.getPlatformFeeAmount() : 0L)
                .totalAmount(order.getAmountTotal() != null ? order.getAmountTotal() : 0L)
                .sellerPayoutAmount(order.getSellerPayoutAmount() != null ? order.getSellerPayoutAmount() : 0L)
                .status(order.getStatus() != null ? order.getStatus().name() : "IN_PROGRESS")
                .escrowStatus(order.getStatus() == Order.OrderStatus.RELEASED || order.getStatus() == Order.OrderStatus.PAID_OUT
                        ? "SETTLED_AND_RELEASED" : "FUNDS_SECURED_IN_ESCROW")
                .build();
    }
}
