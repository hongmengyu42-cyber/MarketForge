package com.marketforge.money;

import com.marketforge.exception.MinimumOrderAmountException;
import com.marketforge.exception.TransactionLimitExceededException;
import lombok.Getter;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

/**
 * Enforces creation-time launch policies on every order creation path (minimum/maximum order amount & currency).
 */
@Component
@Getter
public class OrderCreationPolicy {

    private final long minOrderAmountCents;
    private final long maxOrderAmountCents;

    public OrderCreationPolicy(
            @Value("${marketforge.orders.min-amount-cents:1000}") long minOrderAmountCents,
            @Value("${marketforge.launch.max-order-amount-cents:100000}") long maxOrderAmountCents) {
        this.minOrderAmountCents = minOrderAmountCents;
        this.maxOrderAmountCents = maxOrderAmountCents;
    }

    public String validateNewOrder(long amountMinor, String currency) {
        String normalizedCurrency = MoneyMath.normalizeAndValidateUsd(currency);
        if (amountMinor < minOrderAmountCents) {
            throw new MinimumOrderAmountException(minOrderAmountCents, amountMinor, normalizedCurrency);
        }
        if (maxOrderAmountCents > 0L && amountMinor > maxOrderAmountCents) {
            throw new TransactionLimitExceededException(
                    "MAX_ORDER_AMOUNT_EXCEEDED",
                    "Order amount exceeds the soft-launch maximum of $"
                            + MoneyMath.formatMinorUnitsAsUsdString(maxOrderAmountCents),
                    maxOrderAmountCents,
                    amountMinor
            );
        }
        return normalizedCurrency;
    }
}
