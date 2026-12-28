package com.marketforge.integration;

import com.fasterxml.jackson.databind.JsonNode;
import com.marketforge.entity.*;
import com.marketforge.repository.*;
import com.marketforge.service.ReviewService;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;

import java.time.LocalDateTime;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * Verifies Phase 3 launch scope reduction: ALL deferred features default to OFF
 * and fail cleanly with no dead UI or unintended background mutations.
 */
class FeatureFlagsOffIntegrationTest extends CharacterizationHttpTestSupport {

    @Autowired private ReviewRepository reviewRepository;
    @Autowired private ReviewService reviewService;
    @Autowired private SkillAssessmentRepository skillAssessmentRepository;

    @Test
    @DisplayName("GET /api/v1/config/features is public and reports every Phase 3 flag as false by default")
    void allFeatureFlagsDefaultToFalse() {
        ResponseEntity<JsonNode> resp = restTemplate.getForEntity("/api/v1/config/features", JsonNode.class);
        assertThat(resp.getStatusCode()).isEqualTo(HttpStatus.OK);
        JsonNode data = resp.getBody().get("data");
        assertThat(data.get("ipCertificateEnabled").asBoolean()).isFalse();
        assertThat(data.get("assessmentsEnabled").asBoolean()).isFalse();
        assertThat(data.get("nonStripePayoutsEnabled").asBoolean()).isFalse();
        assertThat(data.get("milestonesEnabled").asBoolean()).isFalse();
        assertThat(data.get("blindReviewAutoRevealEnabled").asBoolean()).isFalse();
        assertThat(data.get("topRatedAutoPromotionEnabled").asBoolean()).isFalse();
        assertThat(data.get("customSplitDisputesEnabled").asBoolean()).isFalse();
    }

    @Test
    @DisplayName("Deferred HTTP endpoints return 404 FEATURE_DISABLED or safe empty list when flags are OFF")
    void deferredEndpointsRespectOffFlags() {
        User buyer = createBuyer("ff-b");
        User seller = createSeller("ff-s");
        User admin = createAdmin("ff-a");
        Listing listing = createActiveListing(seller, 10_000L, 3);
        long orderId = createFundedOrder(buyer, listing);

        // 1. IP Certificate disabled -> 404
        assertThat(getJson("/api/v1/vault/certificate/" + orderId, buyer).getStatusCode())
                .isEqualTo(HttpStatus.NOT_FOUND);

        // 2. Skill assessments disabled -> 404 on list/detail/submit, empty [] on badges
        assertThat(getJson("/api/v1/assessments", buyer).getStatusCode())
                .isEqualTo(HttpStatus.NOT_FOUND);
        SkillAssessment a = skillAssessmentRepository.findAll().stream().findFirst().orElse(null);
        if (a != null) {
            assertThat(getJson("/api/v1/assessments/" + a.getId(), buyer).getStatusCode())
                    .isEqualTo(HttpStatus.NOT_FOUND);
            assertThat(postJson("/api/v1/assessments/" + a.getId() + "/submit", buyer, Map.of("answers", Map.of("1", 0))).getStatusCode())
                    .isEqualTo(HttpStatus.NOT_FOUND);
        }
        ResponseEntity<JsonNode> myBadges = getJson("/api/v1/assessments/badges/me", buyer);
        assertThat(myBadges.getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(myBadges.getBody().get("data")).isEmpty();

        // 3. Bank wire & PayPal payouts rejected; defaultPayoutMethod is STRIPE_CONNECT
        assertThat(getJson("/api/v1/wallet", seller).getBody().get("data").get("defaultPayoutMethod").asText())
                .isEqualTo("STRIPE_CONNECT");
        assertThat(postJson("/api/v1/wallet/payout", seller, Map.of("amount", 1000, "payoutMethod", "BANK_TRANSFER")).getStatusCode())
                .isEqualTo(HttpStatus.BAD_REQUEST);
        assertThat(postJson("/api/v1/wallet/payout", seller, Map.of("amount", 1000, "payoutMethod", "PAYPAL")).getStatusCode())
                .isEqualTo(HttpStatus.BAD_REQUEST);

        // 4. Milestones disabled -> 404
        assertThat(postJson("/api/v1/orders/" + orderId + "/milestones", buyer,
                Map.of("title", "Phase 1", "amount", 5000)).getStatusCode())
                .isEqualTo(HttpStatus.NOT_FOUND);

        // 5. Custom-split & 50/50 dispute verdicts rejected -> 400
        ResponseEntity<JsonNode> disputeResp = postJson("/api/v1/disputes", buyer,
                Map.of("orderId", orderId, "reason", "Issue", "description", "Testing flags off"));
        assertThat(disputeResp.getStatusCode()).isEqualTo(HttpStatus.CREATED);
        long disputeId = disputeResp.getBody().get("data").get("id").asLong();

        assertThat(postJson("/api/v1/admin/disputes/" + disputeId + "/resolve", admin,
                Map.of("verdict", "split_50_50", "rulingNotes", "Test")).getStatusCode())
                .isEqualTo(HttpStatus.BAD_REQUEST);
        assertThat(postJson("/api/v1/admin/disputes/" + disputeId + "/resolve", admin,
                Map.of("verdict", "custom_split", "rulingNotes", "Test",
                        "customBuyerRefundAmount", 5000, "customSellerPayoutAmount", 5000)).getStatusCode())
                .isEqualTo(HttpStatus.BAD_REQUEST);

        // 100% refund verdict still works!
        assertThat(postJson("/api/v1/admin/disputes/" + disputeId + "/resolve", admin,
                Map.of("verdict", "refund_buyer", "rulingNotes", "Full refund allowed")).getStatusCode())
                .isEqualTo(HttpStatus.OK);
    }

    @Test
    @DisplayName("Blind-review auto-reveal scheduler and Top Rated auto-promotion are no-ops when flags are OFF")
    void reviewAutoRevealAndTopRatedPromotionDisabledByDefault() {
        User buyer = createBuyer("ff-rv-b");
        User seller = createSeller("ff-rv-s");
        SellerProfile sp = sellerProfileRepository.findByUserId(seller.getId()).orElseThrow();
        sp.setCompletedOrdersCount(10);
        sp.setIsTopRated(false);
        sellerProfileRepository.save(sp);

        Listing listing = createActiveListing(seller, 10_000L, 3);
        long orderId = createFundedOrder(buyer, listing);
        Order order = orderRepository.findById(orderId).orElseThrow();

        Review review = reviewRepository.saveAndFlush(Review.builder()
                .order(order)
                .listing(listing)
                .reviewer(buyer)
                .targetUser(seller)
                .seller(seller)
                .reviewType(ReviewType.BUYER_TO_SELLER)
                .rating(5)
                .qualityRating(5)
                .communicationRating(5)
                .deadlineRating(5)
                .wouldRecommend(true)
                .comment("Great")
                .isRevealed(false)
                .autoRevealAt(LocalDateTime.now().minusDays(2))
                .build());

        reviewService.autoRevealExpiredReviews();
        assertThat(reviewRepository.findById(review.getId()).orElseThrow().getIsRevealed()).isFalse();

        reviewService.recalculateSellerReputation(seller.getId());
        assertThat(sellerProfileRepository.findByUserId(seller.getId()).orElseThrow().getIsTopRated()).isFalse();
    }
}
