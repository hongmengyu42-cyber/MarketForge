-- Slice 2-5: Server-side skill assessment attempts for timer and retry enforcement

CREATE TABLE IF NOT EXISTS assessment_attempts (
    id            BIGSERIAL PRIMARY KEY,
    user_id       BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    assessment_id BIGINT NOT NULL REFERENCES skill_assessments(id) ON DELETE CASCADE,
    started_at    TIMESTAMPTZ NOT NULL,
    expires_at    TIMESTAMPTZ NOT NULL,
    submitted_at  TIMESTAMPTZ,
    score         INTEGER,
    passed        BOOLEAN
);

CREATE INDEX IF NOT EXISTS idx_assessment_attempts_user_assessment
    ON assessment_attempts(user_id, assessment_id, started_at DESC);
