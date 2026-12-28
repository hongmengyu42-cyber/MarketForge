package com.marketforge.config;

import lombok.Data;
import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.stereotype.Component;

import java.util.Arrays;
import java.util.Set;
import java.util.stream.Collectors;

@Data
@Component
@ConfigurationProperties(prefix = "marketforge.launch")
public class SoftLaunchProperties {

    private boolean paymentsPaused = false;
    private long maxOrderAmountCents = 100_000L;       // $1,000.00 default cap
    private long maxUserDailyVolumeCents = 200_000L;   // $2,000.00 per buyer per 24h
    private boolean inviteOnlyEnabled = false;
    private String allowedEmails = "";
    private String inviteCode = "";

    public Set<String> parsedAllowedEmails() {
        if (allowedEmails == null || allowedEmails.isBlank()) {
            return Set.of();
        }
        return Arrays.stream(allowedEmails.split(","))
                .map(String::trim)
                .map(String::toLowerCase)
                .filter(s -> !s.isBlank())
                .collect(Collectors.toUnmodifiableSet());
    }
}
