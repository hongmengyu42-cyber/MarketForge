package com.marketforge.exception;

import lombok.Getter;

@Getter
public class FeatureDisabledException extends RuntimeException {
    private final String feature;

    public FeatureDisabledException(String feature) {
        super("Feature is currently disabled: " + feature);
        this.feature = feature;
    }
}
