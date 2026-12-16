package com.marketforge.exception;

import lombok.Getter;

@Getter
public class MinimumOrderAmountException extends RuntimeException {
    private final long minAmountCents;
    private final long actualAmountCents;
    private final String currency;

    public MinimumOrderAmountException(long minAmountCents, long actualAmountCents, String currency) {
        super("Order amount (" + actualAmountCents + " cents) must be at least " + minAmountCents + " cents (" + currency.toUpperCase() + ")");
        this.minAmountCents = minAmountCents;
        this.actualAmountCents = actualAmountCents;
        this.currency = currency;
    }
}
