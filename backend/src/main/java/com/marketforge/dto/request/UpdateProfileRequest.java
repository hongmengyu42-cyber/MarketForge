package com.marketforge.dto.request;

import com.fasterxml.jackson.databind.annotation.JsonDeserialize;
import com.marketforge.money.StrictMinorUnitsDeserializer;
import com.marketforge.validation.SafeUrl;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.Size;
import lombok.Data;

@Data
public class UpdateProfileRequest {

    @Size(min = 2, max = 100, message = "Name must be between 2 and 100 characters")
    private String name;

    private String phone;

    // Seller profile fields
    private String displayName;

    @Size(max = 2000, message = "Bio must not exceed 2000 characters")
    private String bio;

    @SafeUrl
    private String avatarUrl;

    @Min(value = 0, message = "Hourly rate must be non-negative")
    @JsonDeserialize(using = StrictMinorUnitsDeserializer.class)
    private Long hourlyRate; // integer minor units (USD cents per hour)
}
