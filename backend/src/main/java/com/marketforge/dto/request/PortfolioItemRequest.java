package com.marketforge.dto.request;

import com.marketforge.validation.SafeUrl;
import jakarta.validation.constraints.NotBlank;
import lombok.Data;

import java.util.List;

@Data
public class PortfolioItemRequest {
    @NotBlank(message = "Title is required")
    private String title;

    private String description;

    @SafeUrl
    private String projectUrl;

    @SafeUrl
    private String thumbnailUrl;

    private List<@SafeUrl String> imageUrls;
    private List<String> skills;
    private String completionDate;
}
