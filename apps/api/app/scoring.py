from __future__ import annotations

from .models import Contribution, FeatureVector, ScoredTrade

WEIGHTS = {
    "price_momentum": 0.18,
    "relative_volume": 0.16,
    "volatility_quality": 0.10,
    "technical_alignment": 0.16,
    "news_sentiment": 0.10,
    "social_sentiment": 0.08,
    "community_agreement": 0.10,
    "historical_success": 0.12,
}

MIN_DOLLAR_VOLUME = 2_000_000
MAX_SPREAD_BPS = 35
SENTIMENT_DIVERGENCE_PENALTY_THRESHOLD = 40
SENTIMENT_DIVERGENCE_PENALTY = 8.0
LOW_COMMUNITY_THRESHOLD = 20
WEAK_TECHNICAL_THRESHOLD = 45
LOW_COMMUNITY_TECHNICAL_PENALTY = 6.0
HIGH_EVENT_RISK_CONFIDENCE_CAP = 72.0
HIGH_EVENT_RISK_NEWS_CLARITY_FLOOR = 45.0


def _contribution(signal: float, weight: float) -> float:
    return weight * ((signal - 50.0) / 50.0) * 100.0


def _risk_level(confidence: float) -> str:
    if confidence >= 85:
        return "low"
    if confidence >= 75:
        return "medium"
    return "high"


def _execution_quality(candidate: FeatureVector) -> tuple[float, list[str]]:
    warnings: list[str] = []
    spread_component = max(0.0, 100.0 - (candidate.spread_bps / MAX_SPREAD_BPS) * 100.0)
    volume_component = min(100.0, (candidate.dollar_volume / 25_000_000) * 100.0)
    quality = round((spread_component * 0.6) + (volume_component * 0.4), 2)

    if candidate.spread_bps > 20:
        warnings.append("Spread is elevated; fills may be worse than expected.")
    if candidate.dollar_volume < 8_000_000:
        warnings.append("Liquidity is moderate; use limit orders and smaller size.")
    if candidate.event_risk_high:
        warnings.append("High event risk; expect sudden volatility and gap behavior.")

    return quality, warnings


def score_trade(candidate: FeatureVector, threshold: int = 75) -> ScoredTrade:
    if candidate.dollar_volume < MIN_DOLLAR_VOLUME:
        return _blocked(candidate, "Insufficient liquidity (< $2M dollar volume).")
    if candidate.spread_bps > MAX_SPREAD_BPS:
        return _blocked(candidate, "Spread too wide (> 35 bps).")
    if candidate.halted:
        return _blocked(candidate, "Symbol currently halted.")
    if candidate.event_risk_high and candidate.news_sentiment < HIGH_EVENT_RISK_NEWS_CLARITY_FLOOR:
        return _blocked(candidate, "Guardrail: high event risk with weak news clarity.")

    contributions: list[Contribution] = []
    total = 50.0
    for factor, weight in WEIGHTS.items():
        points = _contribution(getattr(candidate, factor), weight)
        total += points
        contributions.append(Contribution(factor=factor, points=round(points, 2)))

    penalties = 0.0
    reducers: list[str] = []
    if candidate.sentiment_divergence > SENTIMENT_DIVERGENCE_PENALTY_THRESHOLD:
        penalties += SENTIMENT_DIVERGENCE_PENALTY
        reducers.append("Sentiment divergence penalty (-8).")

    if (
        candidate.community_agreement < LOW_COMMUNITY_THRESHOLD
        and candidate.technical_alignment < WEAK_TECHNICAL_THRESHOLD
    ):
        penalties += LOW_COMMUNITY_TECHNICAL_PENALTY
        reducers.append("Low community agreement + weak technicals (-6).")

    total -= penalties
    total = max(0.0, min(100.0, total))

    if candidate.event_risk_high:
        reducers.append("High event risk capped confidence at 72.")
        total = min(total, HIGH_EVENT_RISK_CONFIDENCE_CAP)

    ranked = sorted(contributions, key=lambda x: x.points, reverse=True)
    positives = [f"{c.factor} (+{c.points})" for c in ranked if c.points > 0][:3]
    negatives = [f"{c.factor} ({c.points})" for c in reversed(ranked) if c.points < 0][:2]
    reducers.extend(negatives)

    confidence = round(total, 2)
    eligible = confidence >= threshold
    execution_quality_score, execution_warnings = _execution_quality(candidate)
    guardrail_note = "Event-risk guardrail active: size down or skip unless plan is high-conviction." if candidate.event_risk_high else None
    summary = (
        f"{candidate.symbol} {candidate.side} setup at {confidence}% confidence; "
        f"top drivers: {', '.join(positives) if positives else 'none'}."
    )

    return ScoredTrade(
        symbol=candidate.symbol,
        company_name=candidate.company_name,
        side=candidate.side,
        horizon_min=candidate.horizon_min,
        confidence=confidence,
        risk_level=_risk_level(confidence),
        eligible=eligible,
        blocked_reason=None,
        entry=candidate.entry,
        stop_loss=candidate.stop_loss,
        take_profit=candidate.take_profit,
        contributions=ranked,
        top_positive_drivers=positives,
        confidence_reducers=reducers,
        summary=summary,
        dollar_volume=round(candidate.dollar_volume, 2),
        spread_bps=round(candidate.spread_bps, 2),
        event_risk_high=candidate.event_risk_high,
        execution_quality_score=execution_quality_score,
        execution_warnings=execution_warnings,
        guardrail_note=guardrail_note,
    )


def _blocked(candidate: FeatureVector, reason: str) -> ScoredTrade:
    return ScoredTrade(
        symbol=candidate.symbol,
        company_name=candidate.company_name,
        side=candidate.side,
        horizon_min=candidate.horizon_min,
        confidence=0.0,
        risk_level="high",
        eligible=False,
        blocked_reason=reason,
        entry=candidate.entry,
        stop_loss=candidate.stop_loss,
        take_profit=candidate.take_profit,
        contributions=[],
        top_positive_drivers=[],
        confidence_reducers=[reason],
        summary=f"{candidate.symbol} blocked: {reason}",
        dollar_volume=round(candidate.dollar_volume, 2),
        spread_bps=round(candidate.spread_bps, 2),
        event_risk_high=candidate.event_risk_high,
        execution_quality_score=0.0,
        execution_warnings=[reason],
        guardrail_note="Blocked by risk guardrail.",
    )
