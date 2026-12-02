CREATE TABLE IF NOT EXISTS player_progress (
    player_id UUID PRIMARY KEY,
    revision BIGINT NOT NULL CHECK (revision >= 0),
    state JSONB NOT NULL,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
