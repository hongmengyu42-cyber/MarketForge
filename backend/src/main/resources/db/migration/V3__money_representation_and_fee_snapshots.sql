-- Phase 1b-2: Standardize minor-unit BIGINT money representation, USD-only currency columns,
-- and Order fee-rate + cumulative-refund snapshots with pre/post row-count & SUM verification.

CREATE TEMP TABLE _v3_money_parity (
    table_name TEXT PRIMARY KEY,
    row_count BIGINT NOT NULL,
    sum_col1 NUMERIC NOT NULL,
    sum_col2 NUMERIC NOT NULL,
    sum_col3 NUMERIC NOT NULL
) ON COMMIT DROP;

DO $$
BEGIN
    INSERT INTO _v3_money_parity VALUES
        ('seller_profiles', (SELECT COUNT(*) FROM seller_profiles), (SELECT COALESCE(SUM(hourly_rate), 0) FROM seller_profiles), 0, 0),
        ('buyer_profiles', (SELECT COUNT(*) FROM buyer_profiles), (SELECT COALESCE(SUM(total_spent), 0) FROM buyer_profiles), 0, 0),
        ('listings', (SELECT COUNT(*) FROM listings), (SELECT COALESCE(SUM(price_amount), 0) FROM listings), 0, 0),
        ('orders', (SELECT COUNT(*) FROM orders), (SELECT COALESCE(SUM(amount_total), 0) FROM orders), (SELECT COALESCE(SUM(platform_fee_amount), 0) FROM orders), (SELECT COALESCE(SUM(seller_payout_amount), 0) FROM orders)),
        ('order_milestones', (SELECT COUNT(*) FROM order_milestones), (SELECT COALESCE(SUM(amount_total), 0) FROM order_milestones), (SELECT COALESCE(SUM(platform_fee_amount), 0) FROM order_milestones), (SELECT COALESCE(SUM(seller_payout_amount), 0) FROM order_milestones)),
        ('custom_offers', (SELECT COUNT(*) FROM custom_offers), (SELECT COALESCE(SUM(price_amount), 0) FROM custom_offers), 0, 0),
        ('jobs', (SELECT COUNT(*) FROM jobs), (SELECT COALESCE(SUM(budget_amount), 0) FROM jobs), (SELECT COALESCE(SUM(budget_max), 0) FROM jobs), 0),
        ('job_proposals', (SELECT COUNT(*) FROM job_proposals), (SELECT COALESCE(SUM(bid_amount), 0) FROM job_proposals), 0, 0),
        ('payout_requests', (SELECT COUNT(*) FROM payout_requests), (SELECT COALESCE(SUM(amount), 0) FROM payout_requests), 0, 0),
        ('disputes', (SELECT COUNT(*) FROM disputes), (SELECT COALESCE(SUM(claim_amount), 0) FROM disputes), (SELECT COALESCE(SUM(refund_amount), 0) FROM disputes), (SELECT COALESCE(SUM(release_amount), 0) FROM disputes)),
        ('dispute_settlement_offers', (SELECT COUNT(*) FROM dispute_settlement_offers), (SELECT COALESCE(SUM(refund_amount), 0) FROM dispute_settlement_offers), (SELECT COALESCE(SUM(release_amount), 0) FROM dispute_settlement_offers), 0),
        ('dispute_resolutions', (SELECT COUNT(*) FROM dispute_resolutions), (SELECT COALESCE(SUM(buyer_refund_amount), 0) FROM dispute_resolutions), (SELECT COALESCE(SUM(seller_payout_amount), 0) FROM dispute_resolutions), 0),
        ('hourly_contracts', (SELECT COUNT(*) FROM hourly_contracts), (SELECT COALESCE(SUM(hourly_rate), 0) FROM hourly_contracts), (SELECT COALESCE(SUM(total_amount_billed), 0) FROM hourly_contracts), 0),
        ('work_sessions', (SELECT COUNT(*) FROM work_sessions), (SELECT COALESCE(SUM(amount_billed), 0) FROM work_sessions), 0, 0),
        ('financial_ledger_accounts', (SELECT COUNT(*) FROM financial_ledger_accounts), (SELECT COALESCE(SUM(balance), 0) FROM financial_ledger_accounts), 0, 0),
        ('financial_ledger_entries', (SELECT COUNT(*) FROM financial_ledger_entries), (SELECT COALESCE(SUM(amount), 0) FROM financial_ledger_entries), 0, 0);
END $$;

-- 1. Widen seller_profiles.hourly_rate from INTEGER -> BIGINT and store minor-unit non-negativity
ALTER TABLE seller_profiles
    ALTER COLUMN hourly_rate TYPE BIGINT;

-- 2. Normalize existing currency values to lowercase 'usd' and standardize VARCHAR(3) + USD CHECK constraints
UPDATE listings SET currency = LOWER(TRIM(currency)) WHERE currency <> 'usd';
UPDATE orders SET currency = LOWER(TRIM(currency)) WHERE currency <> 'usd';
UPDATE financial_ledger_accounts SET currency = LOWER(TRIM(currency)) WHERE currency <> 'usd';

ALTER TABLE financial_ledger_accounts
    ALTER COLUMN currency TYPE VARCHAR(3);

ALTER TABLE listings ADD CONSTRAINT chk_listings_currency_usd CHECK (currency = 'usd');
ALTER TABLE listings ADD CONSTRAINT chk_listings_price_non_negative CHECK (price_amount >= 0);

ALTER TABLE orders ADD COLUMN platform_fee_rate_bps INTEGER NOT NULL DEFAULT 1000;
ALTER TABLE orders ADD COLUMN cumulative_refunded_amount BIGINT NOT NULL DEFAULT 0;
ALTER TABLE orders ADD COLUMN fee_reversed_amount BIGINT NOT NULL DEFAULT 0;
ALTER TABLE orders ADD CONSTRAINT chk_orders_currency_usd CHECK (currency = 'usd');
ALTER TABLE orders ADD CONSTRAINT chk_orders_fee_rate_bps CHECK (platform_fee_rate_bps BETWEEN 0 AND 10000);
ALTER TABLE orders ADD CONSTRAINT chk_orders_amounts_non_negative CHECK (
    amount_total >= 0 AND platform_fee_amount >= 0 AND seller_payout_amount >= 0
    AND cumulative_refunded_amount >= 0 AND fee_reversed_amount >= 0
);

ALTER TABLE buyer_profiles ADD COLUMN currency VARCHAR(3) NOT NULL DEFAULT 'usd';
ALTER TABLE buyer_profiles ADD CONSTRAINT chk_buyer_profiles_currency_usd CHECK (currency = 'usd');

ALTER TABLE order_milestones ADD COLUMN currency VARCHAR(3) NOT NULL DEFAULT 'usd';
ALTER TABLE order_milestones ADD CONSTRAINT chk_order_milestones_currency_usd CHECK (currency = 'usd');

ALTER TABLE custom_offers ADD COLUMN currency VARCHAR(3) NOT NULL DEFAULT 'usd';
ALTER TABLE custom_offers ADD CONSTRAINT chk_custom_offers_currency_usd CHECK (currency = 'usd');

ALTER TABLE jobs ADD COLUMN currency VARCHAR(3) NOT NULL DEFAULT 'usd';
ALTER TABLE jobs ADD CONSTRAINT chk_jobs_currency_usd CHECK (currency = 'usd');

ALTER TABLE job_proposals ADD COLUMN currency VARCHAR(3) NOT NULL DEFAULT 'usd';
ALTER TABLE job_proposals ADD CONSTRAINT chk_job_proposals_currency_usd CHECK (currency = 'usd');

ALTER TABLE payout_requests ADD COLUMN currency VARCHAR(3) NOT NULL DEFAULT 'usd';
ALTER TABLE payout_requests ADD CONSTRAINT chk_payout_requests_currency_usd CHECK (currency = 'usd');

ALTER TABLE disputes ADD COLUMN currency VARCHAR(3) NOT NULL DEFAULT 'usd';
ALTER TABLE disputes ADD CONSTRAINT chk_disputes_currency_usd CHECK (currency = 'usd');

ALTER TABLE dispute_settlement_offers ADD COLUMN currency VARCHAR(3) NOT NULL DEFAULT 'usd';
ALTER TABLE dispute_settlement_offers ADD CONSTRAINT chk_dispute_offers_currency_usd CHECK (currency = 'usd');

ALTER TABLE dispute_resolutions ADD COLUMN currency VARCHAR(3) NOT NULL DEFAULT 'usd';
ALTER TABLE dispute_resolutions ADD CONSTRAINT chk_dispute_resolutions_currency_usd CHECK (currency = 'usd');

ALTER TABLE hourly_contracts ADD COLUMN currency VARCHAR(3) NOT NULL DEFAULT 'usd';
ALTER TABLE hourly_contracts ADD CONSTRAINT chk_hourly_contracts_currency_usd CHECK (currency = 'usd');

ALTER TABLE work_sessions ADD COLUMN currency VARCHAR(3) NOT NULL DEFAULT 'usd';
ALTER TABLE work_sessions ADD CONSTRAINT chk_work_sessions_currency_usd CHECK (currency = 'usd');

ALTER TABLE financial_ledger_accounts ADD CONSTRAINT chk_ledger_accounts_currency_usd CHECK (currency = 'usd');

ALTER TABLE financial_ledger_entries ADD COLUMN currency VARCHAR(3) NOT NULL DEFAULT 'usd';
ALTER TABLE financial_ledger_entries ADD CONSTRAINT chk_ledger_entries_currency_usd CHECK (currency = 'usd');

-- 3. Verify row counts and SUM(old) = SUM(new) parity per migrated table
DO $$
DECLARE
    rec RECORD;
    actual_count BIGINT;
    actual_s1 NUMERIC;
    actual_s2 NUMERIC;
    actual_s3 NUMERIC;
BEGIN
    FOR rec IN SELECT * FROM _v3_money_parity LOOP
        CASE rec.table_name
            WHEN 'seller_profiles' THEN
                SELECT COUNT(*), COALESCE(SUM(hourly_rate), 0), 0, 0 INTO actual_count, actual_s1, actual_s2, actual_s3 FROM seller_profiles;
            WHEN 'buyer_profiles' THEN
                SELECT COUNT(*), COALESCE(SUM(total_spent), 0), 0, 0 INTO actual_count, actual_s1, actual_s2, actual_s3 FROM buyer_profiles;
            WHEN 'listings' THEN
                SELECT COUNT(*), COALESCE(SUM(price_amount), 0), 0, 0 INTO actual_count, actual_s1, actual_s2, actual_s3 FROM listings;
            WHEN 'orders' THEN
                SELECT COUNT(*), COALESCE(SUM(amount_total), 0), COALESCE(SUM(platform_fee_amount), 0), COALESCE(SUM(seller_payout_amount), 0) INTO actual_count, actual_s1, actual_s2, actual_s3 FROM orders;
            WHEN 'order_milestones' THEN
                SELECT COUNT(*), COALESCE(SUM(amount_total), 0), COALESCE(SUM(platform_fee_amount), 0), COALESCE(SUM(seller_payout_amount), 0) INTO actual_count, actual_s1, actual_s2, actual_s3 FROM order_milestones;
            WHEN 'custom_offers' THEN
                SELECT COUNT(*), COALESCE(SUM(price_amount), 0), 0, 0 INTO actual_count, actual_s1, actual_s2, actual_s3 FROM custom_offers;
            WHEN 'jobs' THEN
                SELECT COUNT(*), COALESCE(SUM(budget_amount), 0), COALESCE(SUM(budget_max), 0), 0 INTO actual_count, actual_s1, actual_s2, actual_s3 FROM jobs;
            WHEN 'job_proposals' THEN
                SELECT COUNT(*), COALESCE(SUM(bid_amount), 0), 0, 0 INTO actual_count, actual_s1, actual_s2, actual_s3 FROM job_proposals;
            WHEN 'payout_requests' THEN
                SELECT COUNT(*), COALESCE(SUM(amount), 0), 0, 0 INTO actual_count, actual_s1, actual_s2, actual_s3 FROM payout_requests;
            WHEN 'disputes' THEN
                SELECT COUNT(*), COALESCE(SUM(claim_amount), 0), COALESCE(SUM(refund_amount), 0), COALESCE(SUM(release_amount), 0) INTO actual_count, actual_s1, actual_s2, actual_s3 FROM disputes;
            WHEN 'dispute_settlement_offers' THEN
                SELECT COUNT(*), COALESCE(SUM(refund_amount), 0), COALESCE(SUM(release_amount), 0), 0 INTO actual_count, actual_s1, actual_s2, actual_s3 FROM dispute_settlement_offers;
            WHEN 'dispute_resolutions' THEN
                SELECT COUNT(*), COALESCE(SUM(buyer_refund_amount), 0), COALESCE(SUM(seller_payout_amount), 0), 0 INTO actual_count, actual_s1, actual_s2, actual_s3 FROM dispute_resolutions;
            WHEN 'hourly_contracts' THEN
                SELECT COUNT(*), COALESCE(SUM(hourly_rate), 0), COALESCE(SUM(total_amount_billed), 0), 0 INTO actual_count, actual_s1, actual_s2, actual_s3 FROM hourly_contracts;
            WHEN 'work_sessions' THEN
                SELECT COUNT(*), COALESCE(SUM(amount_billed), 0), 0, 0 INTO actual_count, actual_s1, actual_s2, actual_s3 FROM work_sessions;
            WHEN 'financial_ledger_accounts' THEN
                SELECT COUNT(*), COALESCE(SUM(balance), 0), 0, 0 INTO actual_count, actual_s1, actual_s2, actual_s3 FROM financial_ledger_accounts;
            WHEN 'financial_ledger_entries' THEN
                SELECT COUNT(*), COALESCE(SUM(amount), 0), 0, 0 INTO actual_count, actual_s1, actual_s2, actual_s3 FROM financial_ledger_entries;
        END CASE;

        IF actual_count <> rec.row_count OR actual_s1 <> rec.sum_col1 OR actual_s2 <> rec.sum_col2 OR actual_s3 <> rec.sum_col3 THEN
            RAISE EXCEPTION 'Flyway V3 parity mismatch on table %: before=(count=%, s1=%, s2=%, s3=%), after=(count=%, s1=%, s2=%, s3=%)',
                rec.table_name, rec.row_count, rec.sum_col1, rec.sum_col2, rec.sum_col3,
                actual_count, actual_s1, actual_s2, actual_s3;
        END IF;
    END LOOP;
END $$;
