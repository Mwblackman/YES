CREATE TABLE IF NOT EXISTS users (
    id BIGSERIAL PRIMARY KEY,
    email TEXT UNIQUE NOT NULL,
    handle TEXT UNIQUE,
    role TEXT NOT NULL DEFAULT 'trader',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS subscriptions (
    id BIGSERIAL PRIMARY KEY,
    user_id BIGINT NOT NULL REFERENCES users(id),
    plan TEXT NOT NULL,
    status TEXT NOT NULL,
    renew_at TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS instruments (
    id BIGSERIAL PRIMARY KEY,
    symbol TEXT UNIQUE NOT NULL,
    name TEXT NOT NULL,
    asset_type TEXT NOT NULL DEFAULT 'equity',
    exchange TEXT,
    is_active BOOLEAN NOT NULL DEFAULT TRUE
);

CREATE TABLE IF NOT EXISTS features_snapshot (
    id BIGSERIAL PRIMARY KEY,
    instrument_id BIGINT NOT NULL REFERENCES instruments(id),
    ts TIMESTAMPTZ NOT NULL,
    price_momentum DOUBLE PRECISION NOT NULL,
    relative_volume DOUBLE PRECISION NOT NULL,
    volatility_quality DOUBLE PRECISION NOT NULL,
    technical_alignment DOUBLE PRECISION NOT NULL,
    news_sentiment DOUBLE PRECISION NOT NULL,
    social_sentiment DOUBLE PRECISION NOT NULL,
    community_agreement DOUBLE PRECISION NOT NULL,
    historical_success DOUBLE PRECISION NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_features_snapshot_instrument_ts
    ON features_snapshot (instrument_id, ts DESC);

CREATE TABLE IF NOT EXISTS trade_candidates (
    id BIGSERIAL PRIMARY KEY,
    instrument_id BIGINT NOT NULL REFERENCES instruments(id),
    ts TIMESTAMPTZ NOT NULL,
    side TEXT NOT NULL,
    horizon_min INT NOT NULL,
    entry DOUBLE PRECISION NOT NULL,
    stop_loss DOUBLE PRECISION NOT NULL,
    take_profit DOUBLE PRECISION NOT NULL,
    risk_level TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS trade_scores (
    id BIGSERIAL PRIMARY KEY,
    candidate_id BIGINT NOT NULL REFERENCES trade_candidates(id),
    ts TIMESTAMPTZ NOT NULL,
    confidence DOUBLE PRECISION NOT NULL,
    score_total DOUBLE PRECISION NOT NULL,
    score_breakdown_json JSONB NOT NULL,
    explanation_json JSONB NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_trade_scores_candidate_ts
    ON trade_scores (candidate_id, ts DESC);

CREATE TABLE IF NOT EXISTS alerts (
    id BIGSERIAL PRIMARY KEY,
    user_id BIGINT NOT NULL REFERENCES users(id),
    candidate_id BIGINT REFERENCES trade_candidates(id),
    alert_type TEXT NOT NULL,
    threshold_json JSONB NOT NULL,
    status TEXT NOT NULL DEFAULT 'active',
    triggered_at TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS community_ideas (
    id BIGSERIAL PRIMARY KEY,
    user_id BIGINT NOT NULL REFERENCES users(id),
    instrument_id BIGINT NOT NULL REFERENCES instruments(id),
    side TEXT NOT NULL,
    thesis TEXT NOT NULL,
    horizon_min INT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS community_votes (
    id BIGSERIAL PRIMARY KEY,
    idea_id BIGINT NOT NULL REFERENCES community_ideas(id),
    user_id BIGINT NOT NULL REFERENCES users(id),
    vote SMALLINT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (idea_id, user_id)
);

CREATE TABLE IF NOT EXISTS community_comments (
    id BIGSERIAL PRIMARY KEY,
    idea_id BIGINT NOT NULL REFERENCES community_ideas(id),
    user_id BIGINT NOT NULL REFERENCES users(id),
    body TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS trader_consistency (
    id BIGSERIAL PRIMARY KEY,
    user_id BIGINT NOT NULL REFERENCES users(id),
    window_days INT NOT NULL,
    consistency_score DOUBLE PRECISION NOT NULL,
    win_rate DOUBLE PRECISION,
    sample_size INT NOT NULL DEFAULT 0,
    computed_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (user_id, window_days)
);

