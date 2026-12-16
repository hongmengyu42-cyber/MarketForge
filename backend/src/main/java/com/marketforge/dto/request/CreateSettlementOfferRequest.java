package com.marketforge.dto.request;

import com.fasterxml.jackson.databind.annotation.JsonDeserialize;
import com.marketforge.money.StrictMinorUnitsDeserializer;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.PositiveOrZero;
import jakarta.validation.constraints.Size;
import lombok.Data;

@Data
public class CreateSettlementOfferRequest {
    @NotNull
    @PositiveOrZero
    @JsonDeserialize(using = StrictMinorUnitsDeserializer.class)
    private Long refundAmount; // cents to buyer

    @NotNull
    @PositiveOrZero
    @JsonDeserialize(using = StrictMinorUnitsDeserializer.class)
    private Long releaseAmount; // cents to seller

    @Size(max = 2000)
    private String message;
}
