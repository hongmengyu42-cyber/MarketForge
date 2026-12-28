package com.marketforge.controller;

import com.marketforge.entity.ProcessedStripeEvent;
import com.marketforge.repository.ProcessedStripeEventRepository;
import com.marketforge.service.OrderPaymentTxService;
import com.stripe.exception.SignatureVerificationException;
import com.stripe.model.Charge;
import com.stripe.model.Dispute;
import com.stripe.model.Event;
import com.stripe.model.PaymentIntent;
import com.stripe.net.Webhook;
import io.micrometer.core.instrument.MeterRegistry;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.web.bind.annotation.*;

import java.nio.charset.StandardCharsets;
import java.time.LocalDateTime;
import java.util.List;

/**
 * Stripe Webhook Controller:
 * - Verifies Stripe-Signature HMAC against exact raw request body bytes
 * - Enforces exact-once processing via processed_stripe_events table
 * - Handles payment_intent.*, charge.dispute.*, and charge.refunded safely
 */
@Slf4j
@RestController
@RequestMapping("/api/v1/webhooks")
@RequiredArgsConstructor
public class WebhookController {

    private final OrderPaymentTxService orderPaymentTxService;
    private final ProcessedStripeEventRepository processedEventRepository;
    private final JdbcTemplate jdbcTemplate;

    @Autowired(required = false)
    private MeterRegistry meterRegistry;

    @Value("${stripe.webhook-secret:whsec_placeholder}")
    private String webhookSecret;

    @Value("${marketforge.payments.mock-enabled:false}")
    private boolean mockPaymentsEnabled;

    @PostMapping(value = "/stripe", consumes = "application/json")
    public ResponseEntity<String> handleStripeWebhook(
            @RequestBody byte[] rawBody,
            @RequestHeader(value = "Stripe-Signature", required = false) String sigHeader) {

        if (sigHeader == null || sigHeader.isBlank()) {
            log.warn("Stripe webhook received without Stripe-Signature header — rejected");
            return ResponseEntity.status(HttpStatus.BAD_REQUEST).body("Missing signature header");
        }

        boolean placeholderSecret = webhookSecret == null || webhookSecret.isBlank() || webhookSecret.contains("placeholder");
        if (placeholderSecret) {
            if (mockPaymentsEnabled) {
                log.warn("Stripe webhook signature verification SKIPPED (explicit mock-enabled mode)");
                return ResponseEntity.ok("mock_ack");
            }
            return ResponseEntity.status(HttpStatus.BAD_REQUEST).body("Webhook secret not configured");
        }

        String rawPayload = new String(rawBody, StandardCharsets.UTF_8);
        Event event;
        try {
            event = Webhook.constructEvent(rawPayload, sigHeader, webhookSecret);
        } catch (SignatureVerificationException e) {
            log.error("Stripe webhook signature verification FAILED: {}", e.getMessage());
            incrementMetric("marketforge.stripe.webhook.failures", "invalid_signature");
            return ResponseEntity.status(HttpStatus.BAD_REQUEST).body("Invalid signature");
        }

        String eventId = event.getId();
        String eventType = event.getType();
        if (eventId == null || eventId.isBlank()) {
            return ResponseEntity.status(HttpStatus.BAD_REQUEST).body("Missing event id");
        }

        // Atomic exact-once claim across replicas
        List<String> claimed = jdbcTemplate.query(
                "INSERT INTO processed_stripe_events (event_id, event_type, status, created_at) " +
                        "VALUES (?, ?, 'PROCESSING', NOW()) " +
                        "ON CONFLICT (event_id) DO NOTHING RETURNING event_id",
                (rs, rowNum) -> rs.getString(1),
                eventId,
                eventType
        );
        if (claimed.isEmpty()) {
            ProcessedStripeEvent existing = processedEventRepository.findById(eventId).orElse(null);
            if (existing != null && ("PROCESSED".equals(existing.getStatus()) || "IGNORED".equals(existing.getStatus()))) {
                log.info("Duplicate Stripe webhook ignored: {} ({})", eventType, eventId);
                return ResponseEntity.ok("duplicate_ignored");
            }
            if (existing != null && "PROCESSING".equals(existing.getStatus())) {
                return ResponseEntity.status(HttpStatus.CONFLICT).body("Event currently processing");
            }
            // Previous FAILED attempt -> re-claim for retry
            int updated = jdbcTemplate.update(
                    "UPDATE processed_stripe_events SET status = 'PROCESSING', error_message = NULL " +
                            "WHERE event_id = ? AND status = 'FAILED'",
                    eventId);
            if (updated == 0) {
                return ResponseEntity.ok("duplicate_ignored");
            }
        }

        log.info("Verified Stripe webhook event: {} ({})", eventType, eventId);

        try {
            String objectId = dispatchEvent(event);
            markEventProcessed(eventId, "PROCESSED", objectId, null);
            return ResponseEntity.ok("received");
        } catch (Exception e) {
            log.error("Failed processing Stripe webhook {} ({}): {}", eventType, eventId, e.getMessage(), e);
            markEventProcessed(eventId, "FAILED", null, truncate(e.getMessage(), 1000));
            incrementMetric("marketforge.stripe.webhook.failures", "handler_error");
            return ResponseEntity.status(HttpStatus.INTERNAL_SERVER_ERROR).body("Webhook processing error");
        }
    }

    private String dispatchEvent(Event event) {
        return switch (event.getType()) {
            case "payment_intent.succeeded" -> handlePaymentIntentSucceeded(event);
            case "payment_intent.payment_failed" -> handlePaymentIntentFailed(event);
            case "payment_intent.canceled" -> handlePaymentIntentCanceled(event);
            case "charge.dispute.created" -> handleDisputeCreated(event);
            case "charge.dispute.closed" -> handleDisputeClosed(event);
            case "charge.refunded" -> handleChargeRefunded(event);
            default -> {
                log.debug("Unhandled Stripe event type: {}", event.getType());
                yield null;
            }
        };
    }

    private String handlePaymentIntentSucceeded(Event event) {
        PaymentIntent pi = (PaymentIntent) event.getDataObjectDeserializer().getObject().orElseThrow();
        String orderIdStr = pi.getMetadata() != null ? pi.getMetadata().get("order_id") : null;
        if (orderIdStr != null && !orderIdStr.isBlank()) {
            orderPaymentTxService.confirmVerifiedPayment(
                    null,
                    Long.parseLong(orderIdStr.trim()),
                    pi.getId(),
                    pi.getAmount(),
                    pi.getCurrency(),
                    pi.getLatestCharge(),
                    true
            );
        }
        return pi.getId();
    }

    private String handlePaymentIntentFailed(Event event) {
        PaymentIntent pi = (PaymentIntent) event.getDataObjectDeserializer().getObject().orElseThrow();
        String orderIdStr = pi.getMetadata() != null ? pi.getMetadata().get("order_id") : null;
        if (orderIdStr != null && !orderIdStr.isBlank()) {
            orderPaymentTxService.cancelPendingPaymentFromWebhook(
                    Long.parseLong(orderIdStr.trim()),
                    "Stripe webhook payment_intent.payment_failed");
        }
        return pi.getId();
    }

    private String handlePaymentIntentCanceled(Event event) {
        PaymentIntent pi = (PaymentIntent) event.getDataObjectDeserializer().getObject().orElseThrow();
        String orderIdStr = pi.getMetadata() != null ? pi.getMetadata().get("order_id") : null;
        if (orderIdStr != null && !orderIdStr.isBlank()) {
            orderPaymentTxService.cancelPendingPaymentFromWebhook(
                    Long.parseLong(orderIdStr.trim()),
                    "Stripe webhook payment_intent.canceled");
        }
        return pi.getId();
    }

    private String handleDisputeCreated(Event event) {
        Dispute dispute = (Dispute) event.getDataObjectDeserializer().getObject().orElseThrow();
        long amount = dispute.getAmount() != null ? dispute.getAmount() : 0L;
        orderPaymentTxService.handleChargebackCreated(
                dispute.getId(),
                dispute.getCharge(),
                dispute.getPaymentIntent(),
                amount
        );
        return dispute.getId();
    }

    private String handleDisputeClosed(Event event) {
        Dispute dispute = (Dispute) event.getDataObjectDeserializer().getObject().orElseThrow();
        orderPaymentTxService.handleChargebackClosed(
                dispute.getId(),
                dispute.getCharge(),
                dispute.getPaymentIntent(),
                dispute.getStatus()
        );
        return dispute.getId();
    }

    private String handleChargeRefunded(Event event) {
        Charge charge = (Charge) event.getDataObjectDeserializer().getObject().orElseThrow();
        String refundId = (charge.getRefunds() != null && charge.getRefunds().getData() != null
                && !charge.getRefunds().getData().isEmpty())
                ? charge.getRefunds().getData().get(0).getId()
                : null;
        orderPaymentTxService.reconcileExternalRefundFromWebhook(
                charge.getId(),
                charge.getPaymentIntent(),
                refundId
        );
        return charge.getId();
    }

    private void markEventProcessed(String eventId, String status, String objectId, String errorMsg) {
        processedEventRepository.findById(eventId).ifPresent(ev -> {
            ev.setStatus(status);
            ev.setStripeObjectId(objectId);
            ev.setErrorMessage(errorMsg);
            ev.setProcessedAt(LocalDateTime.now());
            processedEventRepository.save(ev);
        });
    }

    private void incrementMetric(String name, String reason) {
        if (meterRegistry != null) {
            meterRegistry.counter(name, "reason", reason).increment();
        }
    }

    private String truncate(String s, int maxLen) {
        if (s == null) return null;
        return s.length() <= maxLen ? s : s.substring(0, maxLen);
    }
}
