from __future__ import annotations

import os
from datetime import UTC, datetime

import httpx

from .models import PaperTradeRecord, ScoredTrade

OPENAI_API_KEY = os.getenv("OPENAI_API_KEY", "")
OPENAI_MODEL = os.getenv("OPENAI_MODEL", "gpt-4.1-mini")


def generate_coach_reply(
    question: str,
    account_size: float,
    risk_per_trade_pct: float,
    max_daily_risk_pct: float,
    trades: list[ScoredTrade],
    market_session: str,
    performance: dict[str, float | int],
    open_paper_trades: list[PaperTradeRecord],
) -> tuple[str, str, bool]:
    fallback_answer = _fallback_coach_answer(
        question=question,
        account_size=account_size,
        risk_per_trade_pct=risk_per_trade_pct,
        max_daily_risk_pct=max_daily_risk_pct,
        trades=trades,
        market_session=market_session,
        performance=performance,
        open_paper_trades=open_paper_trades,
    )

    if not OPENAI_API_KEY:
        return fallback_answer, "fallback-rules", True

    system_prompt = (
        "You are YES Trading Coach, a cautious mentor for beginner traders. "
        "Never promise profits. Give scenario ranges, concrete risk controls, and plain language. "
        "If user asks expected return, provide conservative/base/aggressive ranges and timeframe assumptions. "
        "Keep answer under 220 words and use concise bullet points."
    )
    context = (
        f"Market session: {market_session}\n"
        f"Account size: ${account_size:,.2f}\n"
        f"Risk per trade: {risk_per_trade_pct:.2f}%\n"
        f"Max daily risk: {max_daily_risk_pct:.2f}%\n"
        f"7d performance: {performance}\n"
        f"Open paper trades: {len(open_paper_trades)}\n"
        f"Top trades snapshot: {[{'symbol': t.symbol, 'side': t.side, 'confidence': t.confidence, 'entry': t.entry, 'stop_loss': t.stop_loss, 'take_profit': t.take_profit, 'horizon_min': t.horizon_min, 'risk_level': t.risk_level} for t in trades[:5]]}"
    )

    try:
        with httpx.Client(timeout=20) as client:
            response = client.post(
                "https://api.openai.com/v1/chat/completions",
                headers={
                    "Authorization": f"Bearer {OPENAI_API_KEY}",
                    "Content-Type": "application/json",
                },
                json={
                    "model": OPENAI_MODEL,
                    "temperature": 0.2,
                    "messages": [
                        {"role": "system", "content": system_prompt},
                        {"role": "system", "content": context},
                        {"role": "user", "content": question},
                    ],
                },
            )
            response.raise_for_status()
            data = response.json()
            text = data["choices"][0]["message"]["content"].strip()
            if not text:
                return fallback_answer, OPENAI_MODEL, True
            return text, OPENAI_MODEL, False
    except Exception:
        return fallback_answer, "fallback-rules", True


def _fallback_coach_answer(
    question: str,
    account_size: float,
    risk_per_trade_pct: float,
    max_daily_risk_pct: float,
    trades: list[ScoredTrade],
    market_session: str,
    performance: dict[str, float | int],
    open_paper_trades: list[PaperTradeRecord],
) -> str:
    _ = question
    if not trades:
        return (
            "I do not see active setups right now. Best move: preserve capital, wait for clearer signals, "
            "and keep risk per trade at or below your configured level."
        )

    top = trades[0]
    risk_budget = account_size * (risk_per_trade_pct / 100)
    daily_budget = account_size * (max_daily_risk_pct / 100)
    risk_per_share = abs(top.entry - top.stop_loss)
    shares = max(1, int(risk_budget // max(risk_per_share, 0.01)))
    conservative_return = risk_budget * 0.5
    base_return = risk_budget * 0.9
    aggressive_return = risk_budget * 1.4

    return (
        f"Based on your current setup, a reasonable next move is to focus on {top.symbol} ({top.side}) with controlled size.\n"
        f"- Market session: {market_session}\n"
        f"- Suggested size: about {shares} shares (risk/share ${risk_per_share:.2f}, risk budget ${risk_budget:.2f})\n"
        f"- Daily max risk cap: ${daily_budget:.2f}\n"
        f"- Expected outcome per trade (not guaranteed): conservative +${conservative_return:.0f}, base +${base_return:.0f}, aggressive +${aggressive_return:.0f}\n"
        f"- Expected timing: around the setup horizon ({top.horizon_min} minutes) or until stop/target is hit\n"
        f"- Current 7d win rate: {performance.get('win_rate', 0)}% across {performance.get('closed_trades', 0)} closed paper trades\n"
        f"- Open paper trades now: {len(open_paper_trades)}\n"
        "This is educational guidance, not financial advice. Use limit orders and respect stop losses."
    )


def now_utc_iso() -> str:
    return datetime.now(UTC).isoformat()
