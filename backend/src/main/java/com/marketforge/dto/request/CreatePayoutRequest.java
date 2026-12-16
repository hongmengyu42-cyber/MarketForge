package com.marketforge.dto.request;

import com.fasterxml.jackson.databind.annotation.JsonDeserialize;
import com.marketforge.money.StrictMinorUnitsDeserializer;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import lombok.Data;

@Data
public class CreatePayoutRequest {

    @NotNull(message = "Withdrawal amount is required")
    @Min(value = 1000, message = "Minimum withdrawal amount is 1000 cents ($10.00)")
    @JsonDeserialize(using = StrictMinorUnitsDeserializer.class)
    private Long amount; // integer minor units (USD cents)

    private String currency;

    @NotBlank(message = "Payout method is required")
    private String payoutMethod; // STRIPE_CONNECT, BANK_TRANSFER, PAYPAL

    private String destinationDetails;
}
