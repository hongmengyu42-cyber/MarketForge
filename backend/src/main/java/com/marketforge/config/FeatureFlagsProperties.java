package com.marketforge.config;

import lombok.Data;
import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.stereotype.Component;

import java.util.LinkedHashMap;
import java.util.Map;

/**
 * Config-driven launch scope flags. Every deferred feature defaults to OFF (false)
 * so invite-only launch runs strictly on the hardened core escrow path.
 */
@Data
@Component
@ConfigurationProperties(prefix = "marketforge.features")
public class FeatureFlagsProperties {

    private boolean ipCertificateEnabled = false;
    private boolean assessmentsEnabled = false;
    private boolean nonStripePayoutsEnabled = false;
    private boolean milestonesEnabled = false;
    private boolean blindReviewAutoRevealEnabled = false;
    private boolean topRatedAutoPromotionEnabled = false;
    private boolean customSplitDisputesEnabled = false;

    public Map<String, Boolean> asMap() {
        Map<String, Boolean> map = new LinkedHashMap<>();
        map.put("ipCertificateEnabled", ipCertificateEnabled);
        map.put("assessmentsEnabled", assessmentsEnabled);
        map.put("nonStripePayoutsEnabled", nonStripePayoutsEnabled);
        map.put("milestonesEnabled", milestonesEnabled);
        map.put("blindReviewAutoRevealEnabled", blindReviewAutoRevealEnabled);
        map.put("topRatedAutoPromotionEnabled", topRatedAutoPromotionEnabled);
        map.put("customSplitDisputesEnabled", customSplitDisputesEnabled);
        return map;
    }
}
