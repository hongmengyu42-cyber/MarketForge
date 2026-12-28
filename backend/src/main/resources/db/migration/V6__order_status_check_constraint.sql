-- Slice 1b-4 (b): Remove unreachable AUTHORIZED/CONFIRMED transient states and enforce strict status CHECK.
UPDATE orders SET status = 'IN_PROGRESS' WHERE status = 'AUTHORIZED';
UPDATE orders SET status = 'RELEASED' WHERE status = 'CONFIRMED';

DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_orders_status_valid') THEN
        ALTER TABLE orders
            ADD CONSTRAINT chk_orders_status_valid
                CHECK (status IN (
                    'PENDING_PAYMENT', 'IN_PROGRESS', 'DELIVERED', 'REVISION_REQUESTED',
                    'DISPUTED', 'RELEASED', 'PAID_OUT', 'REFUNDED', 'CANCELLED', 'FAILED'
                ));
    END IF;
END $$;
