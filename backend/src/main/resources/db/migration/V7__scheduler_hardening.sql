-- Slice 1b-5: Scheduler multi-instance safety (FOR UPDATE SKIP LOCKED support & 24h warning deduplication).

ALTER TABLE orders
    ADD COLUMN IF NOT EXISTS auto_release_warning_sent_at TIMESTAMPTZ;

CREATE INDEX IF NOT EXISTS idx_order_delivered_autorelease_pending
    ON orders (auto_release_at)
    WHERE status = 'DELIVERED' AND auto_release_at IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_order_delivered_warning_pending
    ON orders (auto_release_at)
    WHERE status = 'DELIVERED' AND auto_release_at IS NOT NULL AND auto_release_warning_sent_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_review_unrevealed_autoreveal
    ON reviews (auto_reveal_at)
    WHERE is_revealed = FALSE AND auto_reveal_at IS NOT NULL;
