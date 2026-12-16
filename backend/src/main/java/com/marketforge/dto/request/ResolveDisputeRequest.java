package com.marketforge.dto.request;

import com.fasterxml.jackson.databind.annotation.JsonDeserialize;
import com.marketforge.money.StrictMinorUnitsDeserializer;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.PositiveOrZero;
import jakarta.validation.constraints.Size;
import lombok.Data;

@Data
public class ResolveDisputeRequest {
    @NotBlank
    private String verdict; // refund_buyer, payout_seller, split_50_50, custom_split

    @NotBlank
    @Size(max = 5000)
    private String rulingNotes;

    @PositiveOrZero
    @JsonDeserialize(using = StrictMinorUnitsDeserializer.class)
    private Long customBuyerRefundAmount; // in cents

    @PositiveOrZero
    @JsonDeserialize(using = StrictMinorUnitsDeserializer.class)
    private Long customSellerPayoutAmount; // in cents
}
