package com.marketforge.dto.response;

import com.fasterxml.jackson.annotation.JsonProperty;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class PaymentIntentResponse {

    private String paymentIntentId;

    private String clientSecret;

    private Long amount;

    private Long platformFee;

    private Long totalAmount;

    private String currency;

    private String status;

    private String publishableKey;

    @JsonProperty("isMockMode")
    private boolean isMockMode;

    private Long orderId;

    private String description;
}
