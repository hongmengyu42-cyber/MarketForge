package com.marketforge.dto.request;

import com.fasterxml.jackson.databind.annotation.JsonDeserialize;
import com.marketforge.money.StrictMinorUnitsDeserializer;
import jakarta.validation.constraints.Min;
import lombok.Data;
import java.util.List;

@Data
public class UpdateJobRequest {
    private String title;
    private String description;
    private Long categoryId;
    private String budgetType;
    @Min(500) @JsonDeserialize(using = StrictMinorUnitsDeserializer.class) private Long budgetAmount;
    @Min(500) @JsonDeserialize(using = StrictMinorUnitsDeserializer.class) private Long budgetMax;
    private String currency;
    private String experienceLevel;
    private String duration;
    private String status;
    private List<String> skills;
}
