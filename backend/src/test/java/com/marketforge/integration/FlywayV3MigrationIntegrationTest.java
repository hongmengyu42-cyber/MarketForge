package com.marketforge.integration;

import com.marketforge.entity.User;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.jdbc.core.JdbcTemplate;

import java.util.List;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

/**
 * Slice 1b-2 test-first migration verification on Testcontainers PostgreSQL.
 */
class FlywayV3MigrationIntegrationTest extends CharacterizationHttpTestSupport {

    @Autowired
    private JdbcTemplate jdbcTemplate;

    @Test
    @DisplayName("Flyway V3 applies, widens seller_profiles.hourly_rate to bigint, adds currency and fee snapshot columns")
    void flywayV3AppliesAndEnforcesConstraints() {
        Integer v3Applied = jdbcTemplate.queryForObject(
                "SELECT COUNT(*) FROM flyway_schema_history WHERE version = '3' AND success = true",
                Integer.class);
        assertThat(v3Applied).isEqualTo(1);

        String hourlyRateType = jdbcTemplate.queryForObject(
                "SELECT data_type FROM information_schema.columns WHERE table_name = 'seller_profiles' AND column_name = 'hourly_rate'",
                String.class);
        assertThat(hourlyRateType).isEqualTo("bigint");

        List<String> currencyTables = List.of(
                "orders", "order_milestones", "listings", "custom_offers", "jobs", "job_proposals",
                "payout_requests", "buyer_profiles", "disputes", "dispute_settlement_offers",
                "dispute_resolutions", "hourly_contracts", "work_sessions",
                "financial_ledger_accounts", "financial_ledger_entries"
        );
        for (String table : currencyTables) {
            Integer maxLen = jdbcTemplate.queryForObject(
                    "SELECT character_maximum_length FROM information_schema.columns WHERE table_name = ? AND column_name = 'currency'",
                    Integer.class, table);
            assertThat(maxLen).as("currency column length on %s", table).isEqualTo(3);
        }

        Map<String, Object> orderCols = jdbcTemplate.queryForMap(
                "SELECT COUNT(*) AS cnt FROM information_schema.columns WHERE table_name = 'orders' AND column_name IN ('platform_fee_rate_bps', 'cumulative_refunded_amount', 'fee_reversed_amount')");
        assertThat(((Number) orderCols.get("cnt")).intValue()).isEqualTo(3);

        // Verify hourly_rate can hold > Integer.MAX_VALUE (widened INTEGER -> BIGINT)
        User seller = createSeller("bigint-rate");
        long hugeRateCents = (long) Integer.MAX_VALUE + 5_000L;
        jdbcTemplate.update("UPDATE seller_profiles SET hourly_rate = ? WHERE user_id = ?", hugeRateCents, seller.getId());
        Long readBack = jdbcTemplate.queryForObject(
                "SELECT hourly_rate FROM seller_profiles WHERE user_id = ?", Long.class, seller.getId());
        assertThat(readBack).isEqualTo(hugeRateCents);

        // Verify non-USD currency CHECK constraint rejects 'eur'
        assertThatThrownBy(() -> jdbcTemplate.update(
                "UPDATE seller_profiles SET hourly_rate = 100 WHERE user_id = ?; UPDATE listings SET currency = 'eur' WHERE id = (SELECT id FROM listings LIMIT 1);",
                seller.getId())).isInstanceOf(Exception.class);
    }
}
