# Backend Architecture (V1 Starter)

## Services
- API (`FastAPI`): serves top-trades, explainability payloads, provider status.
- Candidate service: broker/provider abstraction layer.
- Providers:
  - `mock`: local deterministic candidates for dev.
  - `alpaca`: live market snapshots mapped into feature vectors.

## Data Flow
1. Provider fetches market snapshot/candidate inputs.
2. Candidate service returns normalized `FeatureVector` objects.
3. Scoring engine applies weighted contributions and conservative gates.
4. API filters by threshold (`>=75`) and returns top-ranked trades.

## Near-Term Additions
- Postgres persistence for snapshots, candidates, and scores.
- Background worker for 30-second refresh jobs.
- WebSocket channel for live dashboard updates.
- News/social enrichers and sentiment ingestion pipelines.

