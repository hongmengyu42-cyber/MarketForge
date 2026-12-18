package com.marketforge.controller;

import com.marketforge.service.OrderPaymentTxService;
import com.stripe.exception.SignatureVerificationException;
import com.stripe.model.Event;
import com.stripe.model.PaymentIntent;
import com.stripe.net.Webhook;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

/**
 * Stripe Webhook Controller with cryptographic signature verification.
 */
@Slf4j
@RestController
@RequestMapping("/api/v1/webhooks")
@RequiredArgsConstructor
public class WebhookController {

    private final OrderPaymentTxService orderPaymentTxService;

    @Value("${stripe.webhook-secret:whsec_placeholder}")
    private String webhookSecret;

    @Value("${marketforge.payments.mock-enabled:false}")
    private boolean mockPaymentsEnabled;

    @PostMapping(value = "/stripe", consumes = "application/json")
    public ResponseEntity<String> handleStripeWebhook(
            @RequestBody String payload,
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

        Event event;
        try {
            event = Webhook.constructEvent(payload, sigHeader, webhookSecret);
        } catch (SignatureVerificationException e) {
            log.error("Stripe webhook signature verification FAILED: {}", e.getMessage());
            return ResponseEntity.status(HttpStatus.BAD_REQUEST).body("Invalid signature");
        }

        log.info("Verified Stripe webhook event: {} ({})", event.getType(), event.getId());

        switch (event.getType()) {
            case "payment_intent.succeeded" -> handlePaymentIntentSucceeded(event);
            case "payment_intent.payment_failed" -> handlePaymentIntentFailed(event);
            case "payment_intent.canceled" -> handlePaymentIntentCanceled(event);
            default -> log.debug("Unhandled Stripe event type: {}", event.getType());
        }

        return ResponseEntity.ok("received");
    }

    private void handlePaymentIntentSucceeded(Event event) {
        try {
            PaymentIntent pi = (PaymentIntent) event.getDataObjectDeserializer()
                    .getObject().orElseThrow();
            String orderIdStr = pi.getMetadata() != null ? pi.getMetadata().get("order_id") : null;
            if (orderIdStr == null || orderIdStr.isBlank()) {
                return;
            }
            Long orderId = Long.parseLong(orderIdStr.trim());
            orderPaymentTxService.confirmVerifiedPayment(
                    null,
                    orderId,
                    pi.getId(),
                    pi.getAmount(),
                    pi.getCurrency(),
                    pi.getLatestCharge(),
                    true
            );
        } catch (Exception e) {
            log.error("Error processing payment_intent.succeeded webhook", e);
        }
    }

    private void handlePaymentIntentFailed(Event event) {
        try {
            PaymentIntent pi = (PaymentIntent) event.getDataObjectDeserializer()
                    .getObject().orElseThrow();
            String orderIdStr = pi.getMetadata() != null ? pi.getMetadata().get("order_id") : null;
            if (orderIdStr == null || orderIdStr.isBlank()) {
                return;
            }
            orderPaymentTxService.cancelPendingPaymentFromWebhook(
                    Long.parseLong(orderIdStr.trim()),
                    "Stripe webhook payment_intent.payment_failed");
        } catch (Exception e) {
            log.error("Error processing payment_intent.payment_failed webhook", e);
        }
    }

    private void handlePaymentIntentCanceled(Event event) {
        try {
            PaymentIntent pi = (PaymentIntent) event.getDataObjectDeserializer()
                    .getObject().orElseThrow();
            String orderIdStr = pi.getMetadata() != null ? pi.getMetadata().get("order_id") : null;
            if (orderIdStr == null || orderIdStr.isBlank()) {
                return;
            }
            orderPaymentTxService.cancelPendingPaymentFromWebhook(
                    Long.parseLong(orderIdStr.trim()),
                    "Stripe webhook payment_intent.canceled");
        } catch (Exception e) {
            log.error("Error processing payment_intent.canceled webhook", e);
        }
    }
}
