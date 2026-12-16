package com.marketforge.dto.request;

import com.fasterxml.jackson.databind.annotation.JsonDeserialize;
import com.marketforge.money.StrictMinorUnitsDeserializer;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotNull;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class CreatePaymentIntentRequest {

    private Long orderId;

    private Long listingId;

    private Long milestoneId;

    private Long customOfferId;

    @NotNull(message = "Amount is required")
    @Min(value = 1, message = "Amount must be at least 1 cent")
    @JsonDeserialize(using = StrictMinorUnitsDeserializer.class)
    private Long amount; // In minor units (USD cents)

    private String currency; // USD only
}
