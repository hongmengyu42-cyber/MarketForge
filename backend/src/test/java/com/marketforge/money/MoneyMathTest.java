package com.marketforge.money;

import com.marketforge.exception.InvalidMoneyInputException;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

class MoneyMathTest {

    @Test
    @DisplayName("HALF_UP boundary edge cases: 0, 1 cent, 5 cents, 1055 cents at 10% (1000 bps)")
    void feeSplitHalfUpBoundaries() {
        MoneyMath.FeeSplit zero = MoneyMath.calculateFeeAndSeller(0L, 1_000);
        assertThat(zero.feeMinor()).isEqualTo(0L);
        assertThat(zero.sellerMinor()).isEqualTo(0L);

        // 1 cent * 10% = 0.1 -> rounds HALF_UP to 0 fee, 1 seller
        MoneyMath.FeeSplit oneCent = MoneyMath.calculateFeeAndSeller(1L, 1_000);
        assertThat(oneCent.feeMinor()).isEqualTo(0L);
        assertThat(oneCent.sellerMinor()).isEqualTo(1L);

        // 5 cents * 10% = 0.5 -> exact midpoint rounds HALF_UP to 1 fee, 4 seller
        MoneyMath.FeeSplit fiveCents = MoneyMath.calculateFeeAndSeller(5L, 1_000);
        assertThat(fiveCents.feeMinor()).isEqualTo(1L);
        assertThat(fiveCents.sellerMinor()).isEqualTo(4L);

        // 1055 cents * 10% = 105.5 -> HALF_UP to 106 fee, 949 seller
        MoneyMath.FeeSplit tenFiftyFive = MoneyMath.calculateFeeAndSeller(1_055L, 1_000);
        assertThat(tenFiftyFive.feeMinor()).isEqualTo(106L);
        assertThat(tenFiftyFive.sellerMinor()).isEqualTo(949L);

        // 1054 cents * 10% = 105.4 -> HALF_UP to 105 fee, 949 seller
        MoneyMath.FeeSplit tenFiftyFour = MoneyMath.calculateFeeAndSeller(1_054L, 1_000);
        assertThat(tenFiftyFour.feeMinor()).isEqualTo(105L);
        assertThat(tenFiftyFour.sellerMinor()).isEqualTo(949L);
    }

    @Test
    @DisplayName("Rate boundaries (0 bps, 10000 bps) and overflow protection via Math.multiplyExact")
    void rateBoundariesAndOverflow() {
        MoneyMath.FeeSplit zeroRate = MoneyMath.calculateFeeAndSeller(12_345L, 0);
        assertThat(zeroRate.feeMinor()).isEqualTo(0L);
        assertThat(zeroRate.sellerMinor()).isEqualTo(12_345L);

        MoneyMath.FeeSplit fullRate = MoneyMath.calculateFeeAndSeller(12_345L, 10_000);
        assertThat(fullRate.feeMinor()).isEqualTo(12_345L);
        assertThat(fullRate.sellerMinor()).isEqualTo(0L);

        assertThatThrownBy(() -> MoneyMath.calculateFeeAndSeller(-1L, 1_000))
                .isInstanceOf(InvalidMoneyInputException.class);
        assertThatThrownBy(() -> MoneyMath.calculateFeeAndSeller(1_000L, -1))
                .isInstanceOf(InvalidMoneyInputException.class);
        assertThatThrownBy(() -> MoneyMath.calculateFeeAndSeller(1_000L, 10_001))
                .isInstanceOf(InvalidMoneyInputException.class);
        assertThatThrownBy(() -> MoneyMath.calculateFeeAndSeller(Long.MAX_VALUE, 1_000))
                .isInstanceOf(ArithmeticException.class);
    }

    @Test
    @DisplayName("Cumulative partial refunds are order-independent, idempotent, and use snapshotted order rate")
    void repeatedCumulativePartialRefunds() {
        // $10.05 (1005 cents) at snapshotted 1000 bps -> fee=101, seller=904
        long amountMinor = 1_005L;
        int snapshotRateBps = 1_000;
        MoneyMath.FeeSplit initial = MoneyMath.calculateFeeAndSeller(amountMinor, snapshotRateBps);
        assertThat(initial.feeMinor()).isEqualTo(101L);
        assertThat(initial.sellerMinor()).isEqualTo(904L);

        // Sequence A: [300, 205, 500]
        long totalDeltaReversedA = runRefundSequence(amountMinor, snapshotRateBps, initial.feeMinor(), List.of(300L, 205L, 500L));
        // Sequence B: [1, 1, 498, 5, 500]
        long totalDeltaReversedB = runRefundSequence(amountMinor, snapshotRateBps, initial.feeMinor(), List.of(1L, 1L, 498L, 5L, 500L));
        // Sequence C: single 1005 full refund
        long totalDeltaReversedC = runRefundSequence(amountMinor, snapshotRateBps, initial.feeMinor(), List.of(1_005L));

        assertThat(totalDeltaReversedA).isEqualTo(101L);
        assertThat(totalDeltaReversedB).isEqualTo(101L);
        assertThat(totalDeltaReversedC).isEqualTo(101L);
    }

    @Test
    @DisplayName("USD BigDecimal parser rejects > 2 decimal places without rounding and enforces USD-only currency")
    void usdParserAndCurrencyValidation() {
        assertThat(MoneyMath.parseUsdMajorDecimalToMinorUnits("10.55", "amount")).isEqualTo(1_055L);
        assertThat(MoneyMath.parseUsdMajorDecimalToMinorUnits("10.5", "amount")).isEqualTo(1_050L);
        assertThat(MoneyMath.parseUsdMajorDecimalToMinorUnits("10.500", "amount")).isEqualTo(1_050L);

        assertThatThrownBy(() -> MoneyMath.parseUsdMajorDecimalToMinorUnits("10.555", "amount"))
                .isInstanceOf(InvalidMoneyInputException.class);
        assertThatThrownBy(() -> MoneyMath.parseUsdMajorDecimalToMinorUnits("-1.00", "amount"))
                .isInstanceOf(InvalidMoneyInputException.class);

        assertThat(MoneyMath.normalizeAndValidateUsd("USD")).isEqualTo("usd");
        assertThat(MoneyMath.normalizeAndValidateUsd(null)).isEqualTo("usd");
        assertThatThrownBy(() -> MoneyMath.normalizeAndValidateUsd("eur"))
                .isInstanceOf(InvalidMoneyInputException.class);
    }

    private long runRefundSequence(long orderAmount, int snapshotBps, long orderFee, List<Long> deltas) {
        long cumRefund = 0L;
        long bookedFeeReversed = 0L;
        for (long delta : deltas) {
            MoneyMath.RefundFeeReversal rev = MoneyMath.computeCumulativeRefundDelta(
                    orderAmount, snapshotBps, orderFee, cumRefund, delta, bookedFeeReversed);
            cumRefund = rev.cumulativeRefundMinor();
            bookedFeeReversed += rev.feeReversedDeltaMinor();

            assertThat(rev.cumulativeRefundMinor() + rev.feeRetainedMinor() + rev.sellerNetRemainingMinor())
                    .isEqualTo(orderAmount);
            assertThat(bookedFeeReversed).isEqualTo(rev.totalFeeReversedMinor());
        }
        return bookedFeeReversed;
    }

    @Test
    @DisplayName("Cumulative milestone release fee sum equals whole-order fee across awkward splits (333/333/334)")
    void cumulativeMilestoneReleaseMatchesWholeOrderFee() {
        long orderTotal = 1_000L;
        int rateBps = 1_000; // whole order fee = 100, seller = 900

        MoneyMath.CumulativeReleaseDelta m1 = MoneyMath.computeCumulativeReleaseDelta(
                orderTotal, rateBps, 333L, 0L, 0L, 0L);
        MoneyMath.CumulativeReleaseDelta m2 = MoneyMath.computeCumulativeReleaseDelta(
                orderTotal, rateBps, 333L, m1.cumulativeReleasedMinor(), m1.cumulativeFeeMinor(), m1.cumulativeSellerMinor());
        MoneyMath.CumulativeReleaseDelta m3 = MoneyMath.computeCumulativeReleaseDelta(
                orderTotal, rateBps, 334L, m2.cumulativeReleasedMinor(), m2.cumulativeFeeMinor(), m2.cumulativeSellerMinor());

        assertThat(m1.feeDeltaMinor()).isEqualTo(33L);
        assertThat(m1.sellerDeltaMinor()).isEqualTo(300L);
        assertThat(m2.feeDeltaMinor()).isEqualTo(34L);
        assertThat(m2.sellerDeltaMinor()).isEqualTo(299L);
        assertThat(m3.feeDeltaMinor()).isEqualTo(33L);
        assertThat(m3.sellerDeltaMinor()).isEqualTo(301L);

        assertThat(m1.feeDeltaMinor() + m2.feeDeltaMinor() + m3.feeDeltaMinor()).isEqualTo(100L);
        assertThat(m1.sellerDeltaMinor() + m2.sellerDeltaMinor() + m3.sellerDeltaMinor()).isEqualTo(900L);
        assertThat(m3.cumulativeReleasedMinor()).isEqualTo(orderTotal);
    }
}
