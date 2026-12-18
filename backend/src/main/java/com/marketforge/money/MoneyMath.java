package com.marketforge.money;

import com.marketforge.exception.InvalidMoneyInputException;

import java.math.BigDecimal;

/**
 * Pure integer minor-unit money calculations and currency/format validation for MarketForge.
 *
 * <p>All monetary amounts are represented in integer minor units (USD cents) with zero floating-point
 * arithmetic. Multiplications use {@link Math#multiplyExact(long, long)} to fail fast on overflow.
 *
 * <p><strong>Finance policy note (Stripe fees):</strong> Stripe card/ACH processing fees deducted at charge
 * capture are NOT recovered from Stripe when issuing a full or partial refund; the platform absorbs
 * non-refundable processor fees while only the MarketForge platform fee is reversed pro-rata using the
 * cumulative refund rule implemented in {@link #computeCumulativeRefundDelta}.
 */
public final class MoneyMath {

    public static final String LAUNCH_CURRENCY = "usd";
    public static final int DEFAULT_RATE_BPS = 1_000;
    public static final int BPS_DENOMINATOR = 10_000;
    public static final int HALF_BPS_ROUNDER = 5_000;
    public static final int USD_DECIMAL_PLACES = 2;

    public record FeeSplit(long amountMinor, int rateBps, long feeMinor, long sellerMinor) {}

    public record RefundFeeReversal(
            long cumulativeRefundMinor,
            long retainedMinor,
            long feeRetainedMinor,
            long totalFeeReversedMinor,
            long feeReversedDeltaMinor,
            long sellerNetRemainingMinor
    ) {}

    public record CumulativeReleaseDelta(
            long cumulativeReleasedMinor,
            long cumulativeFeeMinor,
            long feeDeltaMinor,
            long cumulativeSellerMinor,
            long sellerDeltaMinor
    ) {}

    private MoneyMath() {}

    /**
     * Compute platform fee once via HALF_UP on minor units and derive seller payout as remainder.
     * Buyer pays {@code amountMinor} with no buyer surcharge.
     */
    public static FeeSplit calculateFeeAndSeller(long amountMinor, int rateBps) {
        if (amountMinor < 0) {
            throw new InvalidMoneyInputException("NEGATIVE_AMOUNT", "Money amount must be non-negative: " + amountMinor);
        }
        if (rateBps < 0 || rateBps > BPS_DENOMINATOR) {
            throw new InvalidMoneyInputException("INVALID_FEE_RATE", "Fee rate bps must be between 0 and 10000: " + rateBps);
        }
        long scaled = Math.multiplyExact(amountMinor, (long) rateBps);
        long feeMinor = (scaled + HALF_BPS_ROUNDER) / BPS_DENOMINATOR;
        long sellerMinor = Math.subtractExact(amountMinor, feeMinor);
        return new FeeSplit(amountMinor, rateBps, feeMinor, sellerMinor);
    }

    /**
     * Compute pro-rata platform fee reversal delta from cumulative buyer refunds using the order's
     * snapshotted {@code orderRateBps}. Order-independent and idempotent across repeated partial refunds.
     *
     * <p>Invariant: {@code cumulativeRefundMinor + feeRetainedMinor + sellerNetRemainingMinor == orderAmountMinor}.
     */
    public static RefundFeeReversal computeCumulativeRefundDelta(
            long orderAmountMinor,
            int orderRateBps,
            long orderFeeMinor,
            long cumulativeRefundBeforeMinor,
            long refundDeltaMinor,
            long feeReversedAlreadyBookedMinor
    ) {
        if (orderAmountMinor < 0 || cumulativeRefundBeforeMinor < 0 || refundDeltaMinor <= 0 || feeReversedAlreadyBookedMinor < 0) {
            throw new InvalidMoneyInputException("INVALID_REFUND_INPUT", "Refund quantities must be positive and valid");
        }
        if (orderRateBps < 0 || orderRateBps > BPS_DENOMINATOR) {
            throw new InvalidMoneyInputException("INVALID_FEE_RATE", "Order fee rate bps out of bounds: " + orderRateBps);
        }
        long cumulativeAfter = Math.addExact(cumulativeRefundBeforeMinor, refundDeltaMinor);
        if (cumulativeAfter > orderAmountMinor) {
            throw new InvalidMoneyInputException("REFUND_EXCEEDS_ORDER",
                    "Cumulative refund " + cumulativeAfter + " exceeds order amount " + orderAmountMinor);
        }

        long retainedMinor = Math.subtractExact(orderAmountMinor, cumulativeAfter);
        long scaledRetained = Math.multiplyExact(retainedMinor, (long) orderRateBps);
        long feeRetainedMinor = (scaledRetained + HALF_BPS_ROUNDER) / BPS_DENOMINATOR;
        long totalFeeReversed = Math.subtractExact(orderFeeMinor, feeRetainedMinor);
        long feeReversedDelta = Math.subtractExact(totalFeeReversed, feeReversedAlreadyBookedMinor);
        long sellerNetRemaining = Math.subtractExact(retainedMinor, feeRetainedMinor);

        return new RefundFeeReversal(
                cumulativeAfter,
                retainedMinor,
                feeRetainedMinor,
                totalFeeReversed,
                feeReversedDelta,
                sellerNetRemaining
        );
    }

    /**
     * Compute platform fee and seller payout deltas from cumulative milestone releases using the
     * order's snapshotted fee rate so the sum of milestone fees equals the whole-order fee.
     */
    public static CumulativeReleaseDelta computeCumulativeReleaseDelta(
            long orderAmountMinor,
            int orderRateBps,
            long releaseDeltaMinor,
            long cumulativeReleasedBeforeMinor,
            long cumulativeFeeBookedBeforeMinor,
            long cumulativeSellerBookedBeforeMinor
    ) {
        if (releaseDeltaMinor <= 0 || cumulativeReleasedBeforeMinor < 0
                || cumulativeFeeBookedBeforeMinor < 0 || cumulativeSellerBookedBeforeMinor < 0) {
            throw new InvalidMoneyInputException("INVALID_RELEASE_INPUT", "Release quantities must be valid");
        }
        long cumulativeAfter = Math.addExact(cumulativeReleasedBeforeMinor, releaseDeltaMinor);
        if (cumulativeAfter > orderAmountMinor) {
            throw new InvalidMoneyInputException("RELEASE_EXCEEDS_ORDER",
                    "Cumulative released amount " + cumulativeAfter + " exceeds order amount " + orderAmountMinor);
        }
        FeeSplit cumulativeTarget = calculateFeeAndSeller(cumulativeAfter, orderRateBps);
        long feeDelta = Math.subtractExact(cumulativeTarget.feeMinor(), cumulativeFeeBookedBeforeMinor);
        long sellerDelta = Math.subtractExact(releaseDeltaMinor, feeDelta);
        long cumulativeSellerAfter = Math.addExact(cumulativeSellerBookedBeforeMinor, sellerDelta);
        return new CumulativeReleaseDelta(
                cumulativeAfter,
                cumulativeTarget.feeMinor(),
                feeDelta,
                cumulativeSellerAfter,
                sellerDelta
        );
    }

    public static int percentToBps(int percent) {
        if (percent < 0 || percent > 100) {
            throw new InvalidMoneyInputException("INVALID_FEE_RATE", "Fee percent must be between 0 and 100: " + percent);
        }
        return Math.multiplyExact(percent, 100);
    }

    /**
     * Validate and normalize launch currency (USD only). Null/blank defaults to {@code "usd"}.
     */
    public static String normalizeAndValidateUsd(String currency) {
        if (currency == null || currency.isBlank()) {
            return LAUNCH_CURRENCY;
        }
        String normalized = currency.trim().toLowerCase();
        if (!LAUNCH_CURRENCY.equals(normalized)) {
            throw new InvalidMoneyInputException("UNSUPPORTED_CURRENCY",
                    "Only USD is supported at launch; received: " + currency);
        }
        return LAUNCH_CURRENCY;
    }

    /**
     * Strict BigDecimal parser for major-unit USD decimal inputs when needed (rejects > 2 decimal places, never rounds).
     */
    public static long parseUsdMajorDecimalToMinorUnits(String raw, String fieldName) {
        if (raw == null || raw.isBlank()) {
            throw new InvalidMoneyInputException("INVALID_MONEY_FORMAT", fieldName + " must not be blank");
        }
        BigDecimal bd;
        try {
            bd = new BigDecimal(raw.trim());
        } catch (NumberFormatException e) {
            throw new InvalidMoneyInputException("INVALID_MONEY_FORMAT", fieldName + " is not a valid decimal number");
        }
        BigDecimal normalized = bd.stripTrailingZeros();
        if (normalized.scale() > USD_DECIMAL_PLACES) {
            throw new InvalidMoneyInputException("EXCESS_DECIMAL_PLACES",
                    fieldName + " exceeds maximum " + USD_DECIMAL_PLACES + " decimal places for USD");
        }
        if (bd.signum() < 0) {
            throw new InvalidMoneyInputException("NEGATIVE_AMOUNT", fieldName + " must not be negative");
        }
        try {
            return bd.movePointRight(USD_DECIMAL_PLACES).longValueExact();
        } catch (ArithmeticException e) {
            throw new InvalidMoneyInputException("INVALID_MONEY_RANGE", fieldName + " is out of range for minor units");
        }
    }

    /**
     * Exact minor-unit formatting without floating point division (e.g., 1055 -> "10.55").
     */
    public static String formatMinorUnitsAsUsdString(long amountMinor) {
        return BigDecimal.valueOf(amountMinor, USD_DECIMAL_PLACES).toPlainString();
    }
}
