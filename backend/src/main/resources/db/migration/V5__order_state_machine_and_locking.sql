-- Slice 1b-4 (a): Concurrency locking versions, cumulative milestone release tracking,
-- refund status tracking, actor audit column, payment expiry, and uniqueness hardening.

-- 1. Concurrency versions, milestone release accumulators, refund status, and payment expiry on orders.
ALTER TABLE orders
    ADD COLUMN IF NOT EXISTS version BIGINT NOT NULL DEFAULT 0,
    ADD COLUMN IF NOT EXISTS refund_status VARCHAR(32) NOT NULL DEFAULT 'NONE',
    ADD COLUMN IF NOT EXISTS payment_expires_at TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS released_milestone_amount BIGINT NOT NULL DEFAULT 0,
    ADD COLUMN IF NOT EXISTS released_milestone_fee_amount BIGINT NOT NULL DEFAULT 0,
    ADD COLUMN IF NOT EXISTS released_milestone_seller_amount BIGINT NOT NULL DEFAULT 0;

UPDATE orders
SET payment_expires_at = COALESCE(created_at, NOW()) + INTERVAL '24 hours'
WHERE status = 'PENDING_PAYMENT' AND payment_expires_at IS NULL;

-- Sum already-approved milestones for existing orders (if any) so remaining release math stays accurate.
UPDATE orders o
SET released_milestone_amount = COALESCE(m.sum_total, 0),
    released_milestone_fee_amount = COALESCE(m.sum_fee, 0),
    released_milestone_seller_amount = COALESCE(m.sum_seller, 0)
FROM (
    SELECT order_id,
           SUM(amount_total) AS sum_total,
           SUM(COALESCE(platform_fee_amount, 0)) AS sum_fee,
           SUM(COALESCE(seller_payout_amount, 0)) AS sum_seller
    FROM order_milestones
    WHERE status = 'approved'
    GROUP BY order_id
) m
WHERE o.id = m.order_id;

DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_orders_refund_status_valid') THEN
        ALTER TABLE orders
            ADD CONSTRAINT chk_orders_refund_status_valid
                CHECK (refund_status IN ('NONE', 'PENDING_STRIPE_REFUND', 'REFUNDED', 'FAILED'));
    END IF;

    -- Guarantee one Stripe PaymentIntent can never fund two orders even if V1 constraint was renamed.
    IF NOT EXISTS (
        SELECT 1
        FROM pg_constraint c
        JOIN pg_class t ON c.conrelid = t.oid
        JOIN pg_attribute a ON a.attrelid = t.oid AND a.attnum = ANY(c.conkey)
        WHERE t.relname = 'orders'
          AND a.attname = 'stripe_payment_intent_id'
          AND c.contype = 'u'
    ) THEN
        ALTER TABLE orders
            ADD CONSTRAINT uq_orders_stripe_payment_intent UNIQUE (stripe_payment_intent_id);
    END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_order_pending_expiry
    ON orders (status, payment_expires_at);

-- 2. Optimistic locking versions on order_milestones and disputes.
ALTER TABLE order_milestones
    ADD COLUMN IF NOT EXISTS version BIGINT NOT NULL DEFAULT 0;

ALTER TABLE disputes
    ADD COLUMN IF NOT EXISTS version BIGINT NOT NULL DEFAULT 0;

-- 3. Explicit actor identity string on transition audit log (e.g. BUYER:12, ADMIN:1, SYSTEM).
ALTER TABLE order_status_transitions
    ADD COLUMN IF NOT EXISTS actor VARCHAR(64);

CREATE INDEX IF NOT EXISTS idx_custom_offer_order_id
    ON custom_offers (order_id);
