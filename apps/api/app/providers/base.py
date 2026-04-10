from __future__ import annotations

from typing import Protocol

from app.models import FeatureVector


class MarketProvider(Protocol):
    def get_trade_candidates(self) -> list[FeatureVector]:
        ...

