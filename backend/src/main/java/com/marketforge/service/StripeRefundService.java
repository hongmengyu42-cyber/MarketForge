package com.marketforge.service;

import com.stripe.model.Refund;
import com.stripe.net.RequestOptions;
import com.stripe.param.RefundCreateParams;
import io.micrometer.core.instrument.MeterRegistry;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;

import java.util.ArrayList;
import java.util.List;
import java.util.Optional;

/**
 * Processes orders marked {@code PENDING_STRIPE_REFUND} via Stripe's Refunds API
 * using deterministic idempotency keys and without holding database locks across network I/O.
 */
@Slf4j
@Service
@RequiredArgsConstructor
public class StripeRefundService {

    private final StripeRefundTxService stripeRefundTxService;

    @Autowired(required = false)
    private MeterRegistry meterRegistry;

    @Value("${stripe.api-key:sk_test_placeholder}")
    private String stripeApiKey;

    @Value("${marketforge.scheduler.batch-size:50}")
    private int batchSize;

    @Value("${marketforge.stripe.refund-max-retries:5}")
    private int maxRetries;

    @Scheduled(fixedDelayString = "${marketforge.stripe.refund-sweep-ms:60000}")
    public int processPendingRefunds() {
        if (!hasConfiguredStripeKey()) {
            return 0;
        }

        List<Long> excludedIds = new ArrayList<>();
        excludedIds.add(-1L);
        int processedCount = 0;

        for (int attempt = 0; attempt < Math.max(1, batchSize); attempt++) {
            Optional<StripeRefundTxService.RefundCandidate> candidateOpt =
                    stripeRefundTxService.claimNextPendingRefund(maxRetries, excludedIds);
            if (candidateOpt.isEmpty()) {
                break;
            }
            StripeRefundTxService.RefundCandidate candidate = candidateOpt.get();
            excludedIds.add(candidate.orderId());

            try {
                RefundCreateParams params = RefundCreateParams.builder()
                        .setPaymentIntent(candidate.paymentIntentId())
                        .setAmount(candidate.refundAmountMinor())
                        .putMetadata("order_id", String.valueOf(candidate.orderId()))
                        .putMetadata("order_number", candidate.orderNumber())
                        .build();

                RequestOptions requestOptions = RequestOptions.builder()
                        .setApiKey(stripeApiKey)
                        .setIdempotencyKey("refund:order:" + candidate.orderId()
                                + ":amount:" + candidate.refundAmountMinor())
                        .build();

                Refund refund = Refund.create(params, requestOptions);
                if (stripeRefundTxService.markRefunded(
                        candidate.orderId(), refund.getId(), candidate.refundAmountMinor())) {
                    processedCount++;
                }
            } catch (Exception ex) {
                log.error("Stripe refund failed for orderId={} pi={}: {}",
                        candidate.orderId(), candidate.paymentIntentId(), ex.getMessage(), ex);
                incrementFailureMetric();
                stripeRefundTxService.markRefundFailure(candidate.orderId(), ex.getMessage(), maxRetries);
            }
        }
        return processedCount;
    }

    private boolean hasConfiguredStripeKey() {
        return stripeApiKey != null && !stripeApiKey.isBlank() && !stripeApiKey.contains("placeholder");
    }

    private void incrementFailureMetric() {
        if (meterRegistry != null) {
            meterRegistry.counter("marketforge.stripe.refund.failures").increment();
        }
    }
}
