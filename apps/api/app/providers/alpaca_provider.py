from __future__ import annotations

from typing import Any

import httpx

from app.models import FeatureVector


class AlpacaMarketProvider:
    """
    Minimal Alpaca-ready provider.
    In mock-only mode this provider is not used, but we keep the integration
    contract in place so we can swap by changing DATA_PROVIDER.
    """

    def __init__(self, api_key: str, secret_key: str, base_url: str) -> None:
        self.api_key = api_key
        self.secret_key = secret_key
        self.base_url = base_url.rstrip("/")

    def get_trade_candidates(self) -> list[FeatureVector]:
        if not self.api_key or not self.secret_key:
            raise ValueError("Alpaca credentials missing. Set ALPACA_API_KEY and ALPACA_SECRET_KEY.")
        snapshots = self._fetch_snapshots(["TSLA", "NVDA", "AAPL", "MSFT", "AMD"])
        return [self._snapshot_to_candidate(item) for item in snapshots]

    def _fetch_snapshots(self, symbols: list[str]) -> list[dict[str, Any]]:
        symbol_list = ",".join(symbols)
        url = f"{self.base_url}/v2/stocks/snapshots?symbols={symbol_list}"
        headers = {
            "APCA-API-KEY-ID": self.api_key,
            "APCA-API-SECRET-KEY": self.secret_key,
        }
        with httpx.Client(timeout=10.0) as client:
            response = client.get(url, headers=headers)
            response.raise_for_status()
        data = response.json()
        snapshots = []
        for symbol, payload in data.get("snapshots", {}).items():
            snapshots.append({"symbol": symbol, "payload": payload})
        return snapshots

    def _snapshot_to_candidate(self, item: dict[str, Any]) -> FeatureVector:
        symbol = item["symbol"]
        payload = item["payload"] or {}
        latest_trade = payload.get("latestTrade") or {}
        latest_quote = payload.get("latestQuote") or {}
        minute_bar = payload.get("minuteBar") or {}
        daily_bar = payload.get("dailyBar") or {}
        prev_daily = payload.get("prevDailyBar") or {}

        price = float(latest_trade.get("p") or minute_bar.get("c") or daily_bar.get("c") or 1.0)
        bid = float(latest_quote.get("bp") or price)
        ask = float(latest_quote.get("ap") or price)
        spread_bps = ((ask - bid) / price) * 10_000 if price > 0 else 999.0
        minute_volume = float(minute_bar.get("v") or 0.0)
        daily_volume = float(daily_bar.get("v") or 1.0)
        prev_close = float(prev_daily.get("c") or price)
        momentum_pct = ((price - prev_close) / prev_close) * 100 if prev_close > 0 else 0.0

        # Simple normalization to keep v1 contract intact; replace with real features later.
        price_momentum = _clamp(50 + (momentum_pct * 4), 0, 100)
        relative_volume = _clamp((minute_volume / max(daily_volume / 390, 1)) * 10, 0, 100)
        volatility_quality = 60.0
        technical_alignment = 60.0
        news_sentiment = 50.0
        social_sentiment = 50.0
        community_agreement = 50.0
        historical_success = 55.0

        side = "long" if momentum_pct >= 0 else "short"
        stop = price * (0.995 if side == "long" else 1.005)
        take = price * (1.01 if side == "long" else 0.99)

        return FeatureVector(
            symbol=symbol,
            company_name=symbol,
            side=side,
            horizon_min=15,
            price_momentum=price_momentum,
            relative_volume=relative_volume,
            volatility_quality=volatility_quality,
            technical_alignment=technical_alignment,
            news_sentiment=news_sentiment,
            social_sentiment=social_sentiment,
            community_agreement=community_agreement,
            historical_success=historical_success,
            dollar_volume=price * minute_volume,
            spread_bps=max(spread_bps, 0.0),
            halted=False,
            event_risk_high=False,
            sentiment_divergence=0,
            entry=round(price, 2),
            stop_loss=round(stop, 2),
            take_profit=round(take, 2),
        )


def _clamp(value: float, minimum: float, maximum: float) -> float:
    return max(minimum, min(maximum, value))

