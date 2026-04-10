import asyncio
from datetime import UTC, datetime, timedelta
from uuid import uuid4

from fastapi import APIRouter, HTTPException, WebSocket, WebSocketDisconnect

from .cache_store import load_last_live_trades, save_last_live_trades
from .coach_service import generate_coach_reply, now_utc_iso
from .config import settings
from .market_session import VALID_MARKET_SESSIONS, current_market_status
from .models import (
    CoachChatRequest,
    CoachChatResponse,
    JournalEntry,
    JournalEntryCreateRequest,
    PaperTradeCloseRequest,
    PaperTradeOpenRequest,
    PaperTradeRecord,
    PaperTradeSyncRequest,
    ScoredTrade,
)
from .scoring import (
    HIGH_EVENT_RISK_CONFIDENCE_CAP,
    LOW_COMMUNITY_TECHNICAL_PENALTY,
    LOW_COMMUNITY_THRESHOLD,
    MAX_SPREAD_BPS,
    MIN_DOLLAR_VOLUME,
    SENTIMENT_DIVERGENCE_PENALTY,
    SENTIMENT_DIVERGENCE_PENALTY_THRESHOLD,
    WEAK_TECHNICAL_THRESHOLD,
    WEIGHTS,
    score_trade,
)
from .services import CandidateService
from .tracking_store import (
    load_journal_entries,
    load_paper_trades,
    save_journal_entries,
    save_paper_trades,
)

router = APIRouter()
candidate_service = CandidateService()
_LAST_LIVE_TRADES: list[ScoredTrade] = []
_LAST_LIVE_UPDATED_UTC: datetime | None = None
_PAPER_TRADES: list[PaperTradeRecord] = load_paper_trades()
_JOURNAL_ENTRIES: list[JournalEntry] = load_journal_entries()
_CACHED_TRADES, _CACHED_UPDATED_UTC = load_last_live_trades()
if _CACHED_TRADES:
    _LAST_LIVE_TRADES = _CACHED_TRADES
    if _CACHED_UPDATED_UTC:
        try:
            _LAST_LIVE_UPDATED_UTC = datetime.fromisoformat(_CACHED_UPDATED_UTC)
        except ValueError:
            _LAST_LIVE_UPDATED_UTC = None


@router.get("/health")
def health() -> dict[str, str]:
    return {"status": "ok"}


@router.get("/v1/top-trades", response_model=list[ScoredTrade])
def get_top_trades(market_time_override: str | None = None) -> list[ScoredTrade]:
    try:
        trades, _ = _compute_top_trades_with_meta(_parse_market_time_override(market_time_override))
        return trades
    except Exception as exc:
        raise HTTPException(status_code=503, detail=f"Candidate provider unavailable: {exc}") from exc


@router.get("/v1/provider-status")
def provider_status(market_time_override: str | None = None) -> dict[str, str]:
    parsed_override = _parse_market_time_override(market_time_override)
    market = current_market_status(override_session=parsed_override)
    _, meta = _compute_top_trades_with_meta(parsed_override)
    return {
        "provider": candidate_service.provider_name,
        "refresh_seconds": str(settings.refresh_seconds),
        "market_session": market.session,
        "market_is_open": str(market.is_open).lower(),
        "mode": meta["mode"],
    }


@router.get("/v1/scoring-config")
def scoring_config() -> dict:
    return {
        "weights": WEIGHTS,
        "threshold": settings.top_trade_threshold,
        "display_max": settings.max_top_trades,
        "rules": {
            "min_dollar_volume": MIN_DOLLAR_VOLUME,
            "max_spread_bps": MAX_SPREAD_BPS,
            "sentiment_divergence_penalty_threshold": SENTIMENT_DIVERGENCE_PENALTY_THRESHOLD,
            "sentiment_divergence_penalty": SENTIMENT_DIVERGENCE_PENALTY,
            "low_community_threshold": LOW_COMMUNITY_THRESHOLD,
            "weak_technical_threshold": WEAK_TECHNICAL_THRESHOLD,
            "low_community_technical_penalty": LOW_COMMUNITY_TECHNICAL_PENALTY,
            "high_event_risk_confidence_cap": HIGH_EVENT_RISK_CONFIDENCE_CAP,
        },
    }


@router.get("/v1/market-status")
def market_status(market_time_override: str | None = None) -> dict[str, str]:
    parsed_override = _parse_market_time_override(market_time_override)
    market = current_market_status(override_session=parsed_override)
    _, meta = _compute_top_trades_with_meta(parsed_override)
    return {
        "session": market.session,
        "is_open": str(market.is_open).lower(),
        "mode": meta["mode"],
        "reason": meta["reason"],
        "timestamp_et": market.timestamp_et,
        "last_live_update_utc": _LAST_LIVE_UPDATED_UTC.isoformat() if _LAST_LIVE_UPDATED_UTC else "",
    }


@router.post("/v1/coach/chat", response_model=CoachChatResponse)
def coach_chat(request: CoachChatRequest) -> CoachChatResponse:
    parsed_override = _parse_market_time_override(request.market_time_override)
    market = current_market_status(override_session=parsed_override)
    trades, _ = _compute_top_trades_with_meta(parsed_override)
    performance = _build_performance_snapshot(days=7)
    open_trades = [trade for trade in _PAPER_TRADES if trade.status == "open"]
    answer, used_model, used_fallback = generate_coach_reply(
        question=request.question,
        account_size=request.account_size,
        risk_per_trade_pct=request.risk_per_trade_pct,
        max_daily_risk_pct=request.max_daily_risk_pct,
        trades=trades,
        market_session=market.session,
        performance=performance,
        open_paper_trades=open_trades,
    )
    return CoachChatResponse(
        answer=answer,
        used_model=used_model,
        used_fallback=used_fallback,
        generated_utc=now_utc_iso(),
    )


@router.get("/v1/paper-trades", response_model=list[PaperTradeRecord])
def get_paper_trades() -> list[PaperTradeRecord]:
    return sorted(_PAPER_TRADES, key=lambda item: item.opened_utc, reverse=True)


@router.post("/v1/paper-trades/open", response_model=PaperTradeRecord)
def open_paper_trade(request: PaperTradeOpenRequest) -> PaperTradeRecord:
    record = PaperTradeRecord(
        id=uuid4().hex[:12],
        symbol=request.symbol.upper(),
        side=request.side,
        entry=request.entry,
        stop_loss=request.stop_loss,
        take_profit=request.take_profit,
        horizon_min=request.horizon_min,
        setup_confidence=request.setup_confidence,
        risk_level=request.risk_level,
        opened_utc=datetime.now(UTC).isoformat(),
        status="open",
        setup_note=request.setup_note,
    )
    _PAPER_TRADES.append(record)
    save_paper_trades(_PAPER_TRADES)
    return record


@router.post("/v1/paper-trades/{trade_id}/sync", response_model=PaperTradeRecord)
def sync_paper_trade(trade_id: str, request: PaperTradeSyncRequest) -> PaperTradeRecord:
    record = _find_trade(trade_id)
    if record.status != "open":
        return record

    outcome = _evaluate_trade_outcome(record, request.current_price)
    if outcome == "open":
        opened_at = datetime.fromisoformat(record.opened_utc)
        if datetime.now(UTC) >= opened_at + timedelta(minutes=record.horizon_min):
            outcome = "timed_out"

    if outcome != "open":
        _close_trade_record(record, exit_price=request.current_price, outcome=outcome, note=request.note)
        save_paper_trades(_PAPER_TRADES)
    return record


@router.post("/v1/paper-trades/{trade_id}/close", response_model=PaperTradeRecord)
def close_paper_trade(trade_id: str, request: PaperTradeCloseRequest) -> PaperTradeRecord:
    record = _find_trade(trade_id)
    if record.status != "open":
        return record
    _close_trade_record(record, exit_price=request.exit_price, outcome="manual_close", note=request.note)
    save_paper_trades(_PAPER_TRADES)
    return record


@router.get("/v1/performance/summary")
def performance_summary(days: int = 7) -> dict[str, float | int]:
    return _build_performance_snapshot(days=days)


def _build_performance_snapshot(days: int = 7) -> dict[str, float | int]:
    days = max(1, min(days, 90))
    cutoff = datetime.now(UTC) - timedelta(days=days)
    closed = [
        trade
        for trade in _PAPER_TRADES
        if trade.status == "closed" and trade.closed_utc and datetime.fromisoformat(trade.closed_utc) >= cutoff
    ]

    wins = [trade for trade in closed if trade.outcome == "target_hit"]
    losses = [trade for trade in closed if trade.outcome in {"stop_hit", "timed_out"}]
    avg_pnl = round(sum((trade.pnl_pct or 0.0) for trade in closed) / len(closed), 3) if closed else 0.0
    win_rate = round((len(wins) / len(closed)) * 100, 2) if closed else 0.0

    return {
        "days": days,
        "closed_trades": len(closed),
        "open_trades": len([trade for trade in _PAPER_TRADES if trade.status == "open"]),
        "wins": len(wins),
        "losses": len(losses),
        "win_rate": win_rate,
        "avg_pnl_pct": avg_pnl,
    }


@router.get("/v1/journal", response_model=list[JournalEntry])
def get_journal(days: int = 14) -> list[JournalEntry]:
    days = max(1, min(days, 180))
    cutoff = datetime.now(UTC) - timedelta(days=days)
    filtered = [entry for entry in _JOURNAL_ENTRIES if datetime.fromisoformat(entry.created_utc) >= cutoff]
    return sorted(filtered, key=lambda item: item.created_utc, reverse=True)


@router.post("/v1/journal", response_model=JournalEntry)
def create_journal_entry(request: JournalEntryCreateRequest) -> JournalEntry:
    if request.linked_trade_id:
        _find_trade(request.linked_trade_id)

    entry = JournalEntry(
        id=uuid4().hex[:12],
        created_utc=datetime.now(UTC).isoformat(),
        symbol=request.symbol.upper(),
        sentiment=request.sentiment,
        note=request.note.strip(),
        linked_trade_id=request.linked_trade_id,
    )
    _JOURNAL_ENTRIES.append(entry)
    save_journal_entries(_JOURNAL_ENTRIES)
    return entry


@router.websocket("/ws/top-trades")
async def top_trades_stream(websocket: WebSocket) -> None:
    await websocket.accept()
    parsed_override = _parse_market_time_override(websocket.query_params.get("market_time_override"))
    try:
        while True:
            trades, meta = _compute_top_trades_with_meta(parsed_override)
            market = current_market_status(override_session=parsed_override)
            await websocket.send_json(
                {
                    "type": "top_trades",
                    "timestamp": datetime.now(UTC).isoformat(),
                    "refresh_seconds": settings.stream_interval_seconds,
                    "provider": candidate_service.provider_name,
                    "market_session": market.session,
                    "market_is_open": market.is_open,
                    "mode": meta["mode"],
                    "reason": meta["reason"],
                    "data": [trade.model_dump() for trade in trades],
                }
            )
            await asyncio.sleep(settings.stream_interval_seconds)
    except WebSocketDisconnect:
        return
    except Exception as exc:
        await websocket.send_json({"type": "error", "message": str(exc)})
        await websocket.close()


def _compute_top_trades_with_meta(market_time_override: str | None = None) -> tuple[list[ScoredTrade], dict[str, str]]:
    global _LAST_LIVE_TRADES
    global _LAST_LIVE_UPDATED_UTC

    market = current_market_status(override_session=market_time_override)
    candidates = candidate_service.get_candidates()
    scored = [score_trade(c, threshold=settings.top_trade_threshold) for c in candidates]
    eligible = [item for item in scored if item.eligible]
    eligible.sort(key=lambda x: x.confidence, reverse=True)
    live_top = eligible[: settings.max_top_trades]

    if market.is_open and live_top:
        _LAST_LIVE_TRADES = live_top
        _LAST_LIVE_UPDATED_UTC = datetime.now(UTC)
        save_last_live_trades(_LAST_LIVE_TRADES, _LAST_LIVE_UPDATED_UTC.isoformat())
        return live_top, {"mode": "live", "reason": "Active market session with eligible live signals."}

    if not market.is_open:
        if _LAST_LIVE_TRADES:
            return _LAST_LIVE_TRADES, {"mode": "last_session", "reason": "Market closed; showing cached last live rankings."}
        return _fallback_rankings(), {"mode": "last_session", "reason": "Market closed; no cache yet, showing fallback rankings."}

    return _fallback_rankings(), {"mode": "fallback", "reason": "No live signals passed threshold; showing conservative fallback rankings."}


def _parse_market_time_override(value: str | None) -> str | None:
    if value is None:
        return None
    normalized = value.strip().lower()
    if normalized in {"", "auto", "none"}:
        return None
    if normalized not in VALID_MARKET_SESSIONS:
        raise HTTPException(
            status_code=400,
            detail=f"Invalid market_time_override '{value}'. Use one of: auto, premarket, regular, after-hours, closed.",
        )
    return normalized


def _fallback_rankings() -> list[ScoredTrade]:
    fallback_threshold = max(55, settings.top_trade_threshold - 15)
    candidates = candidate_service.get_fallback_candidates()
    scored = [score_trade(c, threshold=fallback_threshold) for c in candidates]
    eligible = [item for item in scored if item.eligible]
    eligible.sort(key=lambda x: x.confidence, reverse=True)
    return eligible[: settings.max_top_trades]


def _find_trade(trade_id: str) -> PaperTradeRecord:
    for record in _PAPER_TRADES:
        if record.id == trade_id:
            return record
    raise HTTPException(status_code=404, detail=f"Paper trade '{trade_id}' not found")


def _evaluate_trade_outcome(record: PaperTradeRecord, current_price: float) -> str:
    if record.side == "long":
        if current_price >= record.take_profit:
            return "target_hit"
        if current_price <= record.stop_loss:
            return "stop_hit"
        return "open"

    if current_price <= record.take_profit:
        return "target_hit"
    if current_price >= record.stop_loss:
        return "stop_hit"
    return "open"


def _close_trade_record(record: PaperTradeRecord, exit_price: float, outcome: str, note: str) -> None:
    record.status = "closed"
    record.closed_utc = datetime.now(UTC).isoformat()
    record.exit_price = round(exit_price, 4)
    record.outcome = outcome
    record.close_note = note.strip()

    direction = 1 if record.side == "long" else -1
    pnl_pct = ((exit_price - record.entry) / record.entry) * 100 * direction
    record.pnl_pct = round(pnl_pct, 3)
