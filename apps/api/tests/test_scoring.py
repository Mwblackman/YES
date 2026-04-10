from app.models import FeatureVector
from app.scoring import score_trade


def test_scores_trade_when_eligible() -> None:
    candidate = FeatureVector(
        symbol="TEST",
        company_name="Test Corp",
        side="long",
        horizon_min=15,
        price_momentum=85,
        relative_volume=88,
        volatility_quality=70,
        technical_alignment=84,
        news_sentiment=72,
        social_sentiment=66,
        community_agreement=71,
        historical_success=74,
        dollar_volume=10_000_000,
        spread_bps=10,
        halted=False,
        event_risk_high=False,
        sentiment_divergence=12,
        entry=100.0,
        stop_loss=98.0,
        take_profit=105.0,
    )
    scored = score_trade(candidate, threshold=75)
    assert scored.eligible is True
    assert scored.confidence >= 75


def test_blocks_low_liquidity() -> None:
    candidate = FeatureVector(
        symbol="ILLQ",
        company_name="Illiquid Inc",
        side="short",
        horizon_min=5,
        price_momentum=90,
        relative_volume=90,
        volatility_quality=80,
        technical_alignment=85,
        news_sentiment=60,
        social_sentiment=60,
        community_agreement=60,
        historical_success=60,
        dollar_volume=100_000,
        spread_bps=5,
        halted=False,
        event_risk_high=False,
        sentiment_divergence=0,
        entry=10.0,
        stop_loss=10.2,
        take_profit=9.5,
    )
    scored = score_trade(candidate, threshold=75)
    assert scored.eligible is False
    assert scored.blocked_reason is not None

