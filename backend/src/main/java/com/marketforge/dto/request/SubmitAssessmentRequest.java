package com.marketforge.dto.request;

import jakarta.validation.constraints.NotNull;
import lombok.Data;

import java.util.Map;

@Data
public class SubmitAssessmentRequest {
    // Map questionId -> selectedOptionIndex (0-based)
    @NotNull(message = "answers map is required")
    private Map<Integer, Integer> answers;
}
