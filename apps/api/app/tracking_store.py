from __future__ import annotations

import json
from pathlib import Path
from typing import Any

from app.models import JournalEntry, PaperTradeRecord

CACHE_DIR = Path(__file__).resolve().parents[1] / "cache"
PAPER_TRADES_FILE = CACHE_DIR / "paper_trades.json"
JOURNAL_FILE = CACHE_DIR / "journal_entries.json"


def load_paper_trades() -> list[PaperTradeRecord]:
    return _load_records(PAPER_TRADES_FILE, PaperTradeRecord)


def save_paper_trades(records: list[PaperTradeRecord]) -> None:
    _save_records(PAPER_TRADES_FILE, records)


def load_journal_entries() -> list[JournalEntry]:
    return _load_records(JOURNAL_FILE, JournalEntry)


def save_journal_entries(records: list[JournalEntry]) -> None:
    _save_records(JOURNAL_FILE, records)


def _load_records(path: Path, model_type: type) -> list:
    if not path.exists():
        return []
    try:
        payload = json.loads(path.read_text(encoding="utf-8"))
        raw_items = payload.get("items", [])
        return [model_type.model_validate(item) for item in raw_items]
    except Exception:
        return []


def _save_records(path: Path, records: list) -> None:
    CACHE_DIR.mkdir(parents=True, exist_ok=True)
    payload: dict[str, Any] = {
        "items": [record.model_dump() for record in records],
    }
    path.write_text(json.dumps(payload), encoding="utf-8")
