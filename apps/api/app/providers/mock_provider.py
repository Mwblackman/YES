from __future__ import annotations

from datetime import UTC, datetime

from app.models import FeatureVector


class MockMarketProvider:
    def get_trade_candidates(self) -> list[FeatureVector]:
        pulse = _pulse()
        return [
            FeatureVector(
                symbol="TSLA",
                company_name="Tesla, Inc.",
                side="short",
                horizon_min=15,
                price_momentum=_clamp(78 + pulse * 1.4),
                relative_volume=_clamp(92 + pulse * 0.8),
                volatility_quality=_clamp(74 + pulse * 1.2),
                technical_alignment=_clamp(86 + pulse * 0.9),
                news_sentiment=30,
                social_sentiment=35,
                community_agreement=72,
                historical_success=69,
                dollar_volume=95_000_000,
                spread_bps=12,
                halted=False,
                event_risk_high=False,
                sentiment_divergence=28,
                entry=178.4,
                stop_loss=181.0,
                take_profit=173.2,
            ),
            FeatureVector(
                symbol="NVDA",
                company_name="NVIDIA Corporation",
                side="long",
                horizon_min=60,
                price_momentum=_clamp(84 + pulse * 1.1),
                relative_volume=_clamp(79 + pulse * 0.9),
                volatility_quality=_clamp(66 + pulse * 1.3),
                technical_alignment=_clamp(82 + pulse * 1.0),
                news_sentiment=71,
                social_sentiment=68,
                community_agreement=74,
                historical_success=77,
                dollar_volume=120_000_000,
                spread_bps=9,
                halted=False,
                event_risk_high=False,
                sentiment_divergence=18,
                entry=952.8,
                stop_loss=944.0,
                take_profit=969.0,
            ),
            FeatureVector(
                symbol="PLTR",
                company_name="Palantir Technologies",
                side="long",
                horizon_min=5,
                price_momentum=_clamp(71 + pulse * 1.8),
                relative_volume=_clamp(75 + pulse * 1.4),
                volatility_quality=_clamp(59 + pulse * 1.6),
                technical_alignment=_clamp(64 + pulse * 1.5),
                news_sentiment=58,
                social_sentiment=63,
                community_agreement=44,
                historical_success=56,
                dollar_volume=18_000_000,
                spread_bps=22,
                halted=False,
                event_risk_high=True,
                sentiment_divergence=42,
                entry=28.2,
                stop_loss=27.8,
                take_profit=29.0,
            ),
            FeatureVector(
                symbol="ABC",
                company_name="Low Liquidity Example",
                side="long",
                horizon_min=15,
                price_momentum=90,
                relative_volume=88,
                volatility_quality=68,
                technical_alignment=81,
                news_sentiment=65,
                social_sentiment=61,
                community_agreement=55,
                historical_success=70,
                dollar_volume=450_000,
                spread_bps=15,
                halted=False,
                event_risk_high=False,
                sentiment_divergence=12,
                entry=10.2,
                stop_loss=9.8,
                take_profit=10.9,
            ),
        ]


def _pulse() -> float:
    second = datetime.now(UTC).second
    # Range roughly -3..+3; enough for visible movement without unstable jumps.
    return ((second % 12) - 6) / 2.0


def _clamp(value: float) -> float:
    return max(0.0, min(100.0, value))
