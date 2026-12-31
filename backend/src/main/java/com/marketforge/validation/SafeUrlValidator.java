package com.marketforge.validation;

import jakarta.validation.ConstraintValidator;
import jakarta.validation.ConstraintValidatorContext;

import java.net.URI;

public class SafeUrlValidator implements ConstraintValidator<SafeUrl, String> {

    @Override
    public boolean isValid(String value, ConstraintValidatorContext context) {
        return isSafeUrl(value);
    }

    /**
     * Allows null/blank values (use @NotBlank if required), local "/uploads/..." media paths,
     * and absolute http(s) URLs with a valid host. Rejects javascript:, data:, vbscript:, file:, etc.
     */
    public static boolean isSafeUrl(String value) {
        if (value == null || value.isBlank()) {
            return true;
        }
        String trimmed = value.trim();
        for (int i = 0; i < trimmed.length(); i++) {
            char c = trimmed.charAt(i);
            if (c <= 0x20 || c == '<' || c == '>' || c == '"' || c == '\'' || c == '\\') {
                return false;
            }
        }
        if (trimmed.startsWith("/uploads/")) {
            return !trimmed.startsWith("//") && !trimmed.contains("..");
        }
        try {
            URI uri = URI.create(trimmed);
            String scheme = uri.getScheme();
            String host = uri.getHost();
            if (scheme == null || host == null || host.isBlank()) {
                return false;
            }
            return "http".equalsIgnoreCase(scheme) || "https".equalsIgnoreCase(scheme);
        } catch (IllegalArgumentException ex) {
            return false;
        }
    }

    public static boolean isSafeExternalHttpUrl(String value) {
        if (value == null || value.isBlank()) {
            return false;
        }
        String trimmed = value.trim();
        if (trimmed.startsWith("/")) {
            return false;
        }
        return isSafeUrl(trimmed);
    }
}
