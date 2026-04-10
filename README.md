# YES Trading Platform

Single-screen day trading intelligence platform focused on top high-probability US equity setups with explainable AI ranking.

## V1 Defaults (Locked)
- Audience: beginner/average day traders and small teams
- Market scope: US equities only
- Sessions: premarket, regular, after-hours
- Latency target: 30-second refresh
- Product mode: AI decision-support with conservative recommendations
- Verification: email-only
- Monetization: subscription + ads

## Repo Layout
- `apps/api` FastAPI service for scoring, ranking, and APIs
- `apps/web` frontend placeholder for Next.js dashboard
- `docs` product, scoring, and roadmap docs

## Quick Start (API)
Use Python `3.12` for best compatibility.

```powershell
cd apps/api
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
uvicorn app.main:app --reload --port 8000
```

Open:
- `http://localhost:8000/health`
- `http://localhost:8000/v1/top-trades`
- `http://localhost:8000/v1/provider-status`
- `http://localhost:8000/v1/scoring-config`
- `ws://localhost:8000/ws/top-trades`
- `http://localhost:8000/docs`

## One-Command Startup (Web + API)
From repo root:
```powershell
.\start_live.ps1
```

## Deploy To Render (Free Tier)
This repo includes [`render.yaml`](./render.yaml) for API + web services.

1. Push this repo to GitHub.
2. In Render, click `New` -> `Blueprint` and select this repo.
3. After services are created, update env values:
   - API `ALLOWED_ORIGINS` -> your actual web URL (for example `https://yes-web.onrender.com`)
   - Web `NEXT_PUBLIC_API_BASE_URL` -> your actual API URL (for example `https://yes-api.onrender.com`)
4. Redeploy both services.

You will then have a phone-openable URL using `https://...onrender.com`.

## Provider Mode
- Default mode is `mock` (no API keys required)
- To enable Alpaca:
  - Set `DATA_PROVIDER=alpaca`
  - Set `ALPACA_API_KEY` and `ALPACA_SECRET_KEY`
  - Restart API

## Next Build Step
1. Wire live market/news providers
2. Persist features/scores to Postgres/Timescale
3. Add websocket stream for top-trade updates
