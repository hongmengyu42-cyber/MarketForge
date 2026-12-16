package com.marketforge.money;

import com.fasterxml.jackson.core.JsonParser;
import com.fasterxml.jackson.core.JsonToken;
import com.fasterxml.jackson.databind.DeserializationContext;
import com.fasterxml.jackson.databind.JsonDeserializer;
import com.marketforge.exception.InvalidMoneyInputException;

import java.io.IOException;
import java.math.BigDecimal;

/**
 * Jackson deserializer for integer minor-unit (cent) fields.
 * Uses {@link BigDecimal} token validation and strictly rejects JSON floats, fractional decimals,
 * excess decimal places, and non-numeric values with {@link InvalidMoneyInputException} (HTTP 400).
 * Never silently truncates or rounds.
 */
public class StrictMinorUnitsDeserializer extends JsonDeserializer<Long> {

    @Override
    public Long deserialize(JsonParser p, DeserializationContext ctxt) throws IOException {
        JsonToken token = p.currentToken();
        if (token == JsonToken.VALUE_NULL) {
            return null;
        }
        if (token == JsonToken.VALUE_NUMBER_INT) {
            BigDecimal bd = p.getDecimalValue();
            return toExactMinorUnits(bd, p.currentName());
        }
        if (token == JsonToken.VALUE_NUMBER_FLOAT) {
            throw new InvalidMoneyInputException("MONEY_FLOAT_NOT_ALLOWED",
                    "Money field '" + safeName(p) + "' must be an integer minor-unit amount (cents), not a JSON float");
        }
        if (token == JsonToken.VALUE_STRING) {
            String raw = p.getText();
            if (raw == null || raw.isBlank()) {
                return null;
            }
            try {
                BigDecimal bd = new BigDecimal(raw.trim());
                return toExactMinorUnits(bd, p.currentName());
            } catch (NumberFormatException ex) {
                throw new InvalidMoneyInputException("INVALID_MONEY_FORMAT",
                        "Money field '" + safeName(p) + "' is not a valid integer amount");
            }
        }
        throw new InvalidMoneyInputException("INVALID_MONEY_FORMAT",
                "Money field '" + safeName(p) + "' must be an integer minor-unit value");
    }

    private Long toExactMinorUnits(BigDecimal bd, String fieldName) {
        if (bd.stripTrailingZeros().scale() > 0) {
            throw new InvalidMoneyInputException("EXCESS_DECIMAL_PLACES",
                    "Money field '" + (fieldName != null ? fieldName : "amount") + "' must be expressed as whole minor units (0 decimal places)");
        }
        try {
            return bd.longValueExact();
        } catch (ArithmeticException ex) {
            throw new InvalidMoneyInputException("INVALID_MONEY_RANGE",
                    "Money field '" + (fieldName != null ? fieldName : "amount") + "' is out of integer minor-unit range");
        }
    }

    private String safeName(JsonParser p) throws IOException {
        String name = p.currentName();
        return name != null ? name : "amount";
    }
}
