package com.marketforge.exception;

public class PaymentsPausedException extends RuntimeException {
    public PaymentsPausedException(String message) {
        super(message);
    }
}
