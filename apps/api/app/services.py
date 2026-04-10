from __future__ import annotations

from app.config import settings
from app.models import FeatureVector
from app.providers.alpaca_provider import AlpacaMarketProvider
from app.providers.mock_provider import MockMarketProvider


class CandidateService:
    def __init__(self) -> None:
        self.provider_name = settings.data_provider
        self._provider = self._build_provider()
        self._fallback_provider = MockMarketProvider()

    def get_candidates(self) -> list[FeatureVector]:
        return self._provider.get_trade_candidates()

    def get_fallback_candidates(self) -> list[FeatureVector]:
        return self._fallback_provider.get_trade_candidates()

    def _build_provider(self):
        if self.provider_name == "alpaca":
            return AlpacaMarketProvider(
                api_key=settings.alpaca_api_key,
                secret_key=settings.alpaca_secret_key,
                base_url=settings.alpaca_base_url,
            )
        return MockMarketProvider()
