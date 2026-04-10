from __future__ import annotations

import json
from pathlib import Path
from typing import Any

from app.models import ScoredTrade

CACHE_DIR = Path(__file__).resolve().parents[1] / "cache"
CACHE_FILE = CACHE_DIR / "last_live_trades.json"


def load_last_live_trades() -> tuple[list[ScoredTrade], str]:
    if not CACHE_FILE.exists():
        return [], ""
    try:
        payload = json.loads(CACHE_FILE.read_text(encoding="utf-8"))
        ts = str(payload.get("updated_utc", ""))
        raw_trades = payload.get("trades", [])
        trades = [ScoredTrade.model_validate(item) for item in raw_trades]
        return trades, ts
    except Exception:
        return [], ""


def save_last_live_trades(trades: list[ScoredTrade], updated_utc: str) -> None:
    CACHE_DIR.mkdir(parents=True, exist_ok=True)
    payload: dict[str, Any] = {
        "updated_utc": updated_utc,
        "trades": [trade.model_dump() for trade in trades],
    }
    CACHE_FILE.write_text(json.dumps(payload), encoding="utf-8")

