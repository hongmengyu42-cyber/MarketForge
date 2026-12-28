package com.marketforge.exception;

import lombok.Getter;

@Getter
public class TransactionLimitExceededException extends RuntimeException {
    private final String code;
    private final long limitCents;
    private final long actualCents;

    public TransactionLimitExceededException(String code, String message, long limitCents, long actualCents) {
        super(message);
        this.code = code;
        this.limitCents = limitCents;
        this.actualCents = actualCents;
    }
}
