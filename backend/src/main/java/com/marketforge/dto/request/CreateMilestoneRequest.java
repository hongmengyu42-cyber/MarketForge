package com.marketforge.dto.request;

import com.fasterxml.jackson.databind.annotation.JsonDeserialize;
import com.marketforge.money.StrictMinorUnitsDeserializer;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import lombok.Data;

@Data
public class CreateMilestoneRequest {
    @NotBlank(message = "Title is required")
    private String title;

    private String description;

    @NotNull(message = "Amount is required")
    @Min(value = 100, message = "Amount must be at least 100 cents ($1.00)")
    @JsonDeserialize(using = StrictMinorUnitsDeserializer.class)
    private Long amount; // integer minor units (USD cents)

    private String currency;

    private Integer milestoneIndex;
}
