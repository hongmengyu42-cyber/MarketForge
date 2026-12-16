package com.marketforge.money;

import com.marketforge.exception.MinimumOrderAmountException;
import lombok.Getter;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

/**
 * Enforces creation-time launch policies on every order creation path (minimum order amount & currency).
 */
@Component
@Getter
public class OrderCreationPolicy {

    private final long minOrderAmountCents;

    public OrderCreationPolicy(@Value("${marketforge.orders.min-amount-cents:1000}") long minOrderAmountCents) {
        this.minOrderAmountCents = minOrderAmountCents;
    }

    public String validateNewOrder(long amountMinor, String currency) {
        String normalizedCurrency = MoneyMath.normalizeAndValidateUsd(currency);
        if (amountMinor < minOrderAmountCents) {
            throw new MinimumOrderAmountException(minOrderAmountCents, amountMinor, normalizedCurrency);
        }
        return normalizedCurrency;
    }
}
