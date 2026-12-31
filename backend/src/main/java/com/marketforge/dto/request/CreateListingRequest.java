package com.marketforge.dto.request;

import com.fasterxml.jackson.databind.annotation.JsonDeserialize;
import com.marketforge.money.StrictMinorUnitsDeserializer;
import com.marketforge.validation.SafeUrl;
import jakarta.validation.constraints.*;
import lombok.Data;
import java.util.List;

@Data
public class CreateListingRequest {
    @NotBlank(message = "Title is required")
    @Size(min = 10, max = 200)
    private String title;

    @NotBlank(message = "Description is required")
    @Size(min = 50)
    private String description;

    @NotNull
    @Min(value = 500, message = "Price must be at least 500 cents ($5.00)")
    @JsonDeserialize(using = StrictMinorUnitsDeserializer.class)
    private Long priceAmount; // integer minor units (USD cents)

    private String currency;

    @NotNull @Min(1) @Max(90)
    private Integer deliveryDays;

    @NotNull
    private Long categoryId;

    private Integer revisionsIncluded;
    private List<Long> skillIds;
    private List<String> skills;

    @Size(max = 10, message = "Maximum 10 listing images allowed")
    private List<@SafeUrl String> imageUrls;
}
