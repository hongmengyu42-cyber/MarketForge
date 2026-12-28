-- Phase 5: Soft-launch operational controls (persisted payment kill switch)

CREATE TABLE IF NOT EXISTS platform_controls (
    control_key VARCHAR(64) PRIMARY KEY,
    enabled     BOOLEAN NOT NULL DEFAULT FALSE,
    reason      VARCHAR(500),
    updated_by  BIGINT REFERENCES users(id),
    updated_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

INSERT INTO platform_controls (control_key, enabled, reason)
VALUES ('PAYMENTS_PAUSED', FALSE, 'Initial default')
ON CONFLICT (control_key) DO NOTHING;
