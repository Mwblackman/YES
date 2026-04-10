# YES Web Dashboard

Desktop-first trading dashboard connected to the API in mock mode.

## Run
```powershell
cp .env.example .env.local
npm install
npm run dev
```

Open `http://localhost:3000`.

## Required API
Set `NEXT_PUBLIC_API_BASE_URL` in `.env.local` (default is `http://localhost:8000`).

Expected endpoints:
- `/v1/top-trades`
- `/v1/scoring-config`
- `/ws/top-trades`
