package com.marketforge.exception;

import lombok.Getter;

@Getter
public class InvalidMoneyInputException extends RuntimeException {
    private final String code;

    public InvalidMoneyInputException(String code, String message) {
        super(message);
        this.code = code;
    }
}
