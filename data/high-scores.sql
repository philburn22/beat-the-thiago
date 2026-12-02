CREATE TABLE IF NOT EXISTS high_scores (
    id BIGSERIAL PRIMARY KEY,
    initials VARCHAR(3) NOT NULL CHECK (initials ~ '^[A-Z0-9]{3}$'),
    score INTEGER NOT NULL CHECK (score > 0),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS high_scores_rank_idx ON high_scores (score DESC, id ASC);
