package com.marketforge.integration;

import com.fasterxml.jackson.databind.JsonNode;
import com.marketforge.entity.Listing;
import com.marketforge.entity.Order;
import com.marketforge.entity.User;
import com.marketforge.service.LedgerService;
import com.marketforge.support.StripeBoundaryStub;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;

import org.springframework.test.context.TestPropertySource;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * Slice 1b-2 HTTP contract & validation tests written BEFORE implementation:
 * - No money as JSON floats; excess decimal places rejected with 400
 * - Single currency USD; non-USD rejected with 400
 * - Configurable min order amount (1000 cents / $10.00) enforced across all creation paths -> 422
 * - Fee deducted from amount (no buyer surcharge) using HALF_UP minor units + snapshot rate
 */
@TestPropertySource(properties = {
        "marketforge.features.custom-split-disputes-enabled=true"
})
class MoneyValidationIntegrationTest extends CharacterizationHttpTestSupport {

    @Autowired
    private LedgerService ledgerService;

    @AfterEach
    void verifyLedgerInvariants() {
        assertLedgerInvariants();
    }

    @Test
    @DisplayName("Rejects JSON float money inputs and excess decimal places with HTTP 400")
    void rejectsJsonFloatAndExcessDecimalsWith400() {
        User buyer = createBuyer("dec");
        User seller = createSeller("dec");
        Listing listing = createActiveListing(seller, 2_000L, 3);

        // JSON float in PaymentIntent
        ResponseEntity<JsonNode> floatIntent = postJson("/api/v1/payments/create-intent", buyer, Map.of(
                "listingId", listing.getId(),
                "amount", 10.555,
                "currency", "usd"
        ));
        assertThat(floatIntent.getStatusCode()).isEqualTo(HttpStatus.BAD_REQUEST);

        // String with excess decimals in PaymentIntent
        ResponseEntity<JsonNode> stringDecimalIntent = postJson("/api/v1/payments/create-intent", buyer, Map.of(
                "listingId", listing.getId(),
                "amount", "10.50",
                "currency", "usd"
        ));
        assertThat(stringDecimalIntent.getStatusCode()).isEqualTo(HttpStatus.BAD_REQUEST);

        // Float in listing creation
        ResponseEntity<JsonNode> floatListing = postJson("/api/v1/listings", seller, Map.of(
                "title", "Valid Listing Title Here",
                "description", "Detailed description exceeding fifty characters so Bean Validation reaches price check.",
                "priceAmount", 25.99,
                "deliveryDays", 3,
                "categoryId", listing.getCategory().getId()
        ));
        assertThat(floatListing.getStatusCode()).isEqualTo(HttpStatus.BAD_REQUEST);

        // Float in job creation
        ResponseEntity<JsonNode> floatJob = postJson("/api/v1/jobs", buyer, Map.of(
                "title", "Valid Job Title Here",
                "description", "Detailed job description exceeding twenty characters for validation.",
                "budgetAmount", 99.95
        ));
        assertThat(floatJob.getStatusCode()).isEqualTo(HttpStatus.BAD_REQUEST);

        // Float in payout
        ResponseEntity<JsonNode> floatPayout = postJson("/api/v1/wallet/payout", seller, Map.of(
                "amount", 15.5,
                "payoutMethod", "STRIPE_CONNECT"
        ));
        assertThat(floatPayout.getStatusCode()).isEqualTo(HttpStatus.BAD_REQUEST);
    }

    @Test
    @DisplayName("Rejects non-USD currency with HTTP 400")
    void rejectsNonUsdCurrencyWith400() {
        User buyer = createBuyer("cur");
        User seller = createSeller("cur");
        Listing listing = createActiveListing(seller, 2_000L, 3);

        ResponseEntity<JsonNode> eurIntent = postJson("/api/v1/payments/create-intent", buyer, Map.of(
                "listingId", listing.getId(),
                "amount", 2000,
                "currency", "eur"
        ));
        assertThat(eurIntent.getStatusCode()).isEqualTo(HttpStatus.BAD_REQUEST);

        ResponseEntity<JsonNode> gbpListing = postJson("/api/v1/listings", seller, Map.of(
                "title", "Non-USD Listing Test Title",
                "description", "Detailed description exceeding fifty characters so currency validation runs cleanly.",
                "priceAmount", 2000,
                "currency", "GBP",
                "deliveryDays", 3,
                "categoryId", listing.getCategory().getId()
        ));
        assertThat(gbpListing.getStatusCode()).isEqualTo(HttpStatus.BAD_REQUEST);
    }

    @Test
    @DisplayName("Enforces 1000-cent minimum order amount with HTTP 422 on every order-creation path")
    void enforcesMinimumOrderAmountAcrossAllCreationPaths() {
        User buyer = createBuyer("min");
        User seller = createSeller("min");

        // 1. Listing below 1000 cents (999 cents) -> creating listing succeeds, creating ORDER fails with 422
        Listing cheapListing = createActiveListing(seller, 999L, 3);
        ResponseEntity<JsonNode> orderTooSmall = postJson("/api/v1/orders", buyer, Map.of("listingId", cheapListing.getId()));
        assertThat(orderTooSmall.getStatusCode()).isEqualTo(HttpStatus.UNPROCESSABLE_ENTITY);
        assertThat(orderTooSmall.getBody().get("data").get("minAmountCents").asLong()).isEqualTo(1_000L);

        // Initialize PaymentIntent for listing below 1000 cents -> fails with 422
        ResponseEntity<JsonNode> intentTooSmall = postJson("/api/v1/payments/create-intent", buyer, Map.of(
                "listingId", cheapListing.getId(),
                "amount", 999
        ));
        assertThat(intentTooSmall.getStatusCode()).isEqualTo(HttpStatus.UNPROCESSABLE_ENTITY);
        assertThat(intentTooSmall.getBody().get("data").get("minAmountCents").asLong()).isEqualTo(1_000L);

        // 2. Job proposal hire below 1000 cents (999 cents) -> 422
        ResponseEntity<JsonNode> jobResp = postJson("/api/v1/jobs", buyer, Map.of(
                "title", "Minimum order enforcement job",
                "description", "Testing minimum order enforcement when hiring below 1000 cents.",
                "budgetAmount", 2000
        ));
        assertThat(jobResp.getStatusCode()).isEqualTo(HttpStatus.CREATED);
        long jobId = jobResp.getBody().get("data").get("id").asLong();

        ResponseEntity<JsonNode> propResp = postJson("/api/v1/jobs/" + jobId + "/proposals", seller, Map.of(
                "bidAmount", 999,
                "deliveryDays", 3,
                "coverLetter", "Submitting a bid just below the $10.00 order creation threshold."
        ));
        assertThat(propResp.getStatusCode()).isEqualTo(HttpStatus.CREATED);
        long proposalId = propResp.getBody().get("data").get("id").asLong();

        ResponseEntity<JsonNode> hireTooSmall = postJson("/api/v1/jobs/proposals/" + proposalId + "/hire", buyer, null);
        assertThat(hireTooSmall.getStatusCode()).isEqualTo(HttpStatus.UNPROCESSABLE_ENTITY);
        assertThat(hireTooSmall.getBody().get("data").get("minAmountCents").asLong()).isEqualTo(1_000L);

        // 3. Custom offer accept below 1000 cents (999 cents) -> 422
        long convId = postJson("/api/v1/messaging/conversations", buyer, Map.of(
                "sellerId", seller.getId(),
                "body", "Custom offer minimum check"
        )).getBody().get("data").get("id").asLong();

        long offerId = postJson("/api/v1/messaging/conversations/" + convId + "/offers", seller, Map.of(
                "title", "Small Custom Offer",
                "description", "Offer under 1000 cents",
                "priceAmount", 999,
                "deliveryDays", 2
        )).getBody().get("data").get("id").asLong();

        ResponseEntity<JsonNode> acceptTooSmall = postJson("/api/v1/messaging/offers/" + offerId + "/accept", buyer, null);
        assertThat(acceptTooSmall.getStatusCode()).isEqualTo(HttpStatus.UNPROCESSABLE_ENTITY);
        assertThat(acceptTooSmall.getBody().get("data").get("minAmountCents").asLong()).isEqualTo(1_000L);

        // Exact boundary 1000 cents ($10.00) succeeds
        Listing boundaryListing = createActiveListing(seller, 1_000L, 3);
        ResponseEntity<JsonNode> exactOrder = postJson("/api/v1/orders", buyer, Map.of("listingId", boundaryListing.getId()));
        assertThat(exactOrder.getStatusCode()).isEqualTo(HttpStatus.CREATED);
    }

    @Test
    @DisplayName("PaymentIntent charges exact order minor units (no buyer surcharge) and Order snapshots fee rate + HALF_UP fee")
    void paymentIntentHasNoBuyerSurchargeAndOrderUsesHalfUp() {
        User buyer = createBuyer("halfup");
        User seller = createSeller("halfup");
        Listing listing = createActiveListing(seller, 1_055L, 3);

        ResponseEntity<JsonNode> intentResp = postJson("/api/v1/payments/create-intent", buyer, Map.of(
                "listingId", listing.getId(),
                "amount", 1055,
                "currency", "usd"
        ));
        assertThat(intentResp.getStatusCode()).isEqualTo(HttpStatus.OK);
        JsonNode intentData = intentResp.getBody().get("data");
        assertThat(intentData.get("amount").asLong()).isEqualTo(1_055L);
        assertThat(intentData.get("platformFee").asLong()).isEqualTo(106L); // HALF_UP(1055 * 1000 / 10000)
        assertThat(intentData.get("totalAmount").asLong()).isEqualTo(1_055L); // NO buyer surcharge

        StripeBoundaryStub.RecordedRequest stripeReq = stripeStub.getRequests().get(0);
        assertThat(stripeReq.formParams().get("amount")).isEqualTo("1055");

        ResponseEntity<JsonNode> orderResp = postJson("/api/v1/orders", buyer, Map.of("listingId", listing.getId()));
        assertThat(orderResp.getStatusCode()).isEqualTo(HttpStatus.CREATED);
        JsonNode orderData = orderResp.getBody().get("data");
        assertThat(orderData.get("amountTotal").asLong()).isEqualTo(1_055L);
        assertThat(orderData.get("platformFeeAmount").asLong()).isEqualTo(106L);
        assertThat(orderData.get("sellerPayoutAmount").asLong()).isEqualTo(949L);
        assertThat(orderData.get("platformFeeRateBps").asInt()).isEqualTo(1_000);

        Order saved = orderRepository.findById(orderData.get("id").asLong()).orElseThrow();
        assertThat(saved.getPlatformFeeAmount()).isEqualTo(106L);
        assertThat(saved.getSellerPayoutAmount()).isEqualTo(949L);
        assertThat(saved.getPlatformFeeRateBps()).isEqualTo(1_000);
    }

    @Test
    @DisplayName("Partial refund reverses fee using snapshotted platform_fee_rate_bps rather than current config")
    void partialRefundUsesOrderSnapshottedRateBps() {
        User buyer = createBuyer("snap");
        User seller = createSeller("snap");
        User admin = createAdmin("snap");
        Listing listing = createActiveListing(seller, 1_005L, 3);

        // Simulate an order created historically under a 20% fee rate (2000 bps -> fee=201, seller=804)
        // while current server config is 10% (1000 bps).
        Order legacyRateOrder = orderRepository.saveAndFlush(Order.builder()
                .orderNumber("ORD-SNAP-" + System.nanoTime())
                .buyer(buyer)
                .seller(seller)
                .listing(listing)
                .status(Order.OrderStatus.DELIVERED)
                .amountTotal(1_005L)
                .platformFeeAmount(201L)
                .sellerPayoutAmount(804L)
                .platformFeeRateBps(2_000)
                .cumulativeRefundedAmount(0L)
                .feeReversedAmount(0L)
                .currency("usd")
                .build());
        ledgerService.recordEscrowCapture(legacyRateOrder);

        long disputeId = postJson("/api/v1/disputes", buyer, Map.of(
                "orderId", legacyRateOrder.getId(),
                "reason", "Partial delivery",
                "description", "Testing snapshotted rate fee reversal"
        )).getBody().get("data").get("id").asLong();

        // Refund 500 cents -> retained 505 cents @ snapshotted 2000 bps -> feeRetained = 101 -> feeReversed = 201 - 101 = 100
        ResponseEntity<JsonNode> resolved = postJson("/api/v1/admin/disputes/" + disputeId + "/resolve", admin, Map.of(
                "verdict", "custom_split",
                "rulingNotes", "Partial split verifying snapshotted fee rate",
                "customBuyerRefundAmount", 500,
                "customSellerPayoutAmount", 404
        ));
        assertThat(resolved.getStatusCode()).isEqualTo(HttpStatus.OK);

        Order updated = orderRepository.findById(legacyRateOrder.getId()).orElseThrow();
        assertThat(updated.getCumulativeRefundedAmount()).isEqualTo(500L);
        assertThat(updated.getFeeReversedAmount()).isEqualTo(100L); // NOT 50L from current 10% config!
    }
}
