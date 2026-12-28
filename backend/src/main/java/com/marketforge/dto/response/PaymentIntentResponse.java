package com.marketforge.dto.response;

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

    private boolean isMockMode;

    private Long orderId;

    private String description;
}
