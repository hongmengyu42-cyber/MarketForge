-- Enforce case-insensitive email uniqueness on active (non-soft-deleted) users
ALTER TABLE users DROP CONSTRAINT IF EXISTS uq_users_email;

CREATE UNIQUE INDEX uq_users_email_lower
    ON users (LOWER(email))
    WHERE deleted_at IS NULL;
