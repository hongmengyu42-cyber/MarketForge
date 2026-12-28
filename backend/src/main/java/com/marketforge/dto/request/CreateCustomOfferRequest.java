package com.marketforge.dto.request;

import com.fasterxml.jackson.databind.annotation.JsonDeserialize;
import com.marketforge.money.StrictMinorUnitsDeserializer;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import lombok.Data;

@Data
public class CreateCustomOfferRequest {

    @NotBlank(message = "Title is required")
    private String title;

    private String description;

    @NotNull(message = "Price is required")
    @Min(value = 500, message = "Minimum price is 500 cents ($5.00)")
    @JsonDeserialize(using = StrictMinorUnitsDeserializer.class)
    private Long priceAmount; // integer minor units (USD cents)

    private String currency;

    @NotNull(message = "Delivery days is required")
    @Min(value = 1, message = "Minimum delivery is 1 day")
    private Integer deliveryDays;
}
