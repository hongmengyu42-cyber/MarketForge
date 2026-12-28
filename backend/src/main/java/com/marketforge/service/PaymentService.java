package com.marketforge.service;

import com.marketforge.dto.request.ConfirmPaymentRequest;
import com.marketforge.dto.request.CreatePaymentIntentRequest;
import com.marketforge.dto.response.OrderResponse;
import com.marketforge.dto.response.PaymentIntentResponse;
import com.marketforge.entity.User;
import com.marketforge.exception.BusinessException;
import com.marketforge.exception.PaymentGatewayException;
import com.marketforge.money.MoneyMath;
import com.stripe.Stripe;
import com.stripe.exception.InvalidRequestException;
import com.stripe.exception.StripeException;
import com.stripe.model.PaymentIntent;
import com.stripe.param.PaymentIntentCreateParams;
import io.micrometer.core.instrument.MeterRegistry;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;

import java.util.UUID;

@Service
@RequiredArgsConstructor
@Slf4j
public class PaymentService {

    private final OrderPaymentTxService orderPaymentTxService;

    @Autowired(required = false)
    private MeterRegistry meterRegistry;

    @Autowired(required = false)
    private PlatformControlService platformControlService;

    @Value("${stripe.api-key:sk_test_placeholder}")
    private String stripeApiKey;

    @Value("${stripe.publishable-key:pk_test_placeholder}")
    private String stripePublishableKey;

    @Value("${stripe.platform-fee-percent:10}")
    private int platformFeePercent;

    @Value("${marketforge.payments.mock-enabled:false}")
    private boolean mockPaymentsEnabled;

    public PaymentIntentResponse createPaymentIntent(User buyer, CreatePaymentIntentRequest req) {
        if (platformControlService != null) {
            platformControlService.requirePaymentsNotPaused();
        }
        if (req.getAmount() == null || req.getAmount() <= 0) {
            throw new BusinessException("INVALID_AMOUNT", "Amount must be greater than 0 cents");
        }
        String currency = MoneyMath.normalizeAndValidateUsd(req.getCurrency());
        if (platformControlService != null && req.getOrderId() == null) {
            platformControlService.enforceBuyerDailyCap(buyer.getId(), req.getAmount());
        }

        OrderPaymentTxService.OrderSummaryForIntent summary;
        if (req.getOrderId() != null) {
            summary = orderPaymentTxService.loadOrderForIntentCreation(buyer, req.getOrderId(), req.getAmount(), currency);
        } else if (req.getListingId() != null) {
            var order = orderPaymentTxService.createPendingListingOrder(buyer, req.getListingId(), req.getAmount(), currency);
            summary = new OrderPaymentTxService.OrderSummaryForIntent(order.getId(), order.getAmountTotal(), order.getCurrency());
        } else {
            throw new BusinessException("INVALID_REQUEST", "Either orderId or listingId must be provided");
        }

        int rateBps = MoneyMath.percentToBps(platformFeePercent);
        MoneyMath.FeeSplit split = MoneyMath.calculateFeeAndSeller(summary.amountTotal(), rateBps);
        long platformFeeCents = split.feeMinor();
        long totalCents = split.amountMinor();

        boolean hasConfiguredKey = stripeApiKey != null && !stripeApiKey.isBlank() && !stripeApiKey.contains("placeholder");
        if (!hasConfiguredKey) {
            if (!mockPaymentsEnabled) {
                throw new PaymentGatewayException("STRIPE_NOT_CONFIGURED",
                        "Stripe API key is not configured and mock payments are disabled");
            }
            String paymentIntentId = "pi_mf_test_" + UUID.randomUUID().toString().substring(0, 14);
            String clientSecret = paymentIntentId + "_secret_" + UUID.randomUUID().toString().substring(0, 16);
            return PaymentIntentResponse.builder()
                    .paymentIntentId(paymentIntentId)
                    .clientSecret(clientSecret)
                    .amount(totalCents)
                    .platformFee(platformFeeCents)
                    .totalAmount(totalCents)
                    .currency(summary.currency())
                    .status("requires_payment_method")
                    .publishableKey(stripePublishableKey)
                    .isMockMode(true)
                    .orderId(summary.orderId())
                    .description("MarketForge 100% Escrow Protected Hold (Mock Mode)")
                    .build();
        }

        try {
            Stripe.apiKey = stripeApiKey;
            PaymentIntentCreateParams.Builder paramsBuilder = PaymentIntentCreateParams.builder()
                    .setAmount(totalCents)
                    .setCurrency(summary.currency())
                    .setDescription("MarketForge Escrow Deposit")
                    .putMetadata("buyer_id", String.valueOf(buyer.getId()))
                    .putMetadata("order_id", String.valueOf(summary.orderId()));

            if (req.getListingId() != null) {
                paramsBuilder.putMetadata("listing_id", String.valueOf(req.getListingId()));
            }
            if (req.getMilestoneId() != null) {
                paramsBuilder.putMetadata("milestone_id", String.valueOf(req.getMilestoneId()));
            }

            PaymentIntent intent = PaymentIntent.create(paramsBuilder.build());
            return PaymentIntentResponse.builder()
                    .paymentIntentId(intent.getId())
                    .clientSecret(intent.getClientSecret())
                    .amount(totalCents)
                    .platformFee(platformFeeCents)
                    .totalAmount(totalCents)
                    .currency(summary.currency())
                    .status("requires_payment_method")
                    .publishableKey(stripePublishableKey)
                    .isMockMode(false)
                    .orderId(summary.orderId())
                    .description("MarketForge 100% Escrow Protected Hold")
                    .build();
        } catch (StripeException e) {
            incrementPaymentFailure("create_intent", "stripe_error");
            throw new PaymentGatewayException("PAYMENT_INTENT_FAILED",
                    "Unable to initialize Stripe payment intent: " + e.getMessage(), e);
        }
    }

    /**
     * Verifies PaymentIntent status, amount, currency, and REQUIRED order_id metadata with Stripe FIRST
     * without holding any database row lock during the network call, then acquires Order row lock
     * inside OrderPaymentTxService to transition PENDING_PAYMENT -> IN_PROGRESS and capture escrow.
     */
    public OrderResponse confirmPayment(User buyer, ConfirmPaymentRequest req) {
        boolean hasConfiguredKey = stripeApiKey != null && !stripeApiKey.isBlank() && !stripeApiKey.contains("placeholder");
        if (!hasConfiguredKey) {
            throw new PaymentGatewayException("STRIPE_NOT_CONFIGURED",
                    "Stripe API key is not configured for payment verification");
        }

        PaymentIntent pi;
        try {
            Stripe.apiKey = stripeApiKey;
            pi = PaymentIntent.retrieve(req.getPaymentIntentId());
        } catch (InvalidRequestException e) {
            incrementPaymentFailure("confirm", "invalid_request");
            throw new BusinessException("INVALID_PAYMENT_INTENT",
                    "Stripe PaymentIntent not found or invalid: " + req.getPaymentIntentId());
        } catch (StripeException e) {
            incrementPaymentFailure("confirm", "stripe_error");
            throw new PaymentGatewayException("PAYMENT_VERIFICATION_FAILED",
                    "Unable to verify PaymentIntent with Stripe: " + e.getMessage(), e);
        }

        if (!"succeeded".equalsIgnoreCase(pi.getStatus())) {
            throw new BusinessException("PAYMENT_NOT_SUCCEEDED",
                    "Stripe PaymentIntent is not succeeded (status: " + pi.getStatus() + ")");
        }

        String rawOrderId = pi.getMetadata() != null ? pi.getMetadata().get("order_id") : null;
        if (rawOrderId == null || rawOrderId.isBlank()) {
            throw new BusinessException("MISSING_ORDER_METADATA",
                    "Stripe PaymentIntent is missing required order_id metadata");
        }

        long stripeOrderId;
        try {
            stripeOrderId = Long.parseLong(rawOrderId.trim());
        } catch (NumberFormatException e) {
            throw new BusinessException("MISSING_ORDER_METADATA",
                    "Stripe PaymentIntent has invalid order_id metadata: " + rawOrderId);
        }

        if (req.getOrderId() != null && !req.getOrderId().equals(stripeOrderId)) {
            throw new BusinessException("PAYMENT_ORDER_MISMATCH",
                    "PaymentIntent order_id (" + stripeOrderId + ") does not match requested orderId (" + req.getOrderId() + ")");
        }

        return orderPaymentTxService.confirmVerifiedPayment(
                buyer,
                stripeOrderId,
                pi.getId(),
                pi.getAmount(),
                pi.getCurrency(),
                pi.getLatestCharge(),
                false
        );
    }

    private void incrementPaymentFailure(String op, String reason) {
        if (meterRegistry != null) {
            meterRegistry.counter("marketforge.stripe.payment.failures", "op", op, "reason", reason).increment();
        }
    }
}
