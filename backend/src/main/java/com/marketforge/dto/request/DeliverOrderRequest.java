package com.marketforge.dto.request;

import com.marketforge.validation.SafeUrl;
import jakarta.validation.constraints.Size;
import lombok.Data;
import java.util.List;

@Data
public class DeliverOrderRequest {
    @Size(max = 5000, message = "Delivery notes must be 5000 characters or fewer")
    private String notes;

    @SafeUrl
    @Size(max = 1000, message = "Source URL must be 1000 characters or fewer")
    private String sourceUrl;

    @Size(max = 20, message = "Maximum 20 attachments allowed")
    private List<@SafeUrl String> attachments;
}
