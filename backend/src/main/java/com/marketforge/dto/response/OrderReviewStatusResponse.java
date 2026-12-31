package com.marketforge.dto.response;

import com.fasterxml.jackson.annotation.JsonProperty;
import lombok.Builder;
import lombok.Data;

import java.time.LocalDateTime;

@Data
@Builder
public class OrderReviewStatusResponse {
    private Long orderId;
    private String orderNumber;

    @JsonProperty("isCompleted")
    private boolean isCompleted;

    private boolean canReview;
    private boolean hasBuyerReviewed;
    private boolean hasSellerReviewed;

    @JsonProperty("isRevealed")
    private boolean isRevealed;

    private LocalDateTime autoRevealAt;
    private Long daysLeftToReveal;

    private ReviewDto myReview;
    private ReviewDto counterpartReview;
}
