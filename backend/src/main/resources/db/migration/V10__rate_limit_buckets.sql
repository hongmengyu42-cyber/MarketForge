-- Slice 2-4: Distributed PostgreSQL-backed rate limiting table (multi-instance safe)

CREATE TABLE IF NOT EXISTS rate_limit_buckets (
    bucket_key   VARCHAR(160) PRIMARY KEY,
    window_start TIMESTAMPTZ NOT NULL,
    count        INTEGER NOT NULL,
    expires_at   TIMESTAMPTZ NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_rate_limit_buckets_expires ON rate_limit_buckets(expires_at);
