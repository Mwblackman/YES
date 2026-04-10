import os

from pydantic import BaseModel, Field


class Settings(BaseModel):
    top_trade_threshold: int = 75
    max_top_trades: int = 10
    refresh_seconds: int = 30
    stream_interval_seconds: int = 5
    data_provider: str = Field(default="mock", pattern="^(mock|alpaca)$")
    alpaca_api_key: str = ""
    alpaca_secret_key: str = ""
    alpaca_base_url: str = "https://data.alpaca.markets"


settings = Settings(
    top_trade_threshold=int(os.getenv("TOP_TRADE_THRESHOLD", "75")),
    max_top_trades=int(os.getenv("MAX_TOP_TRADES", "10")),
    refresh_seconds=int(os.getenv("REFRESH_SECONDS", "30")),
    stream_interval_seconds=int(os.getenv("STREAM_INTERVAL_SECONDS", "5")),
    data_provider=os.getenv("DATA_PROVIDER", "mock").lower(),
    alpaca_api_key=os.getenv("ALPACA_API_KEY", ""),
    alpaca_secret_key=os.getenv("ALPACA_SECRET_KEY", ""),
    alpaca_base_url=os.getenv("ALPACA_BASE_URL", "https://data.alpaca.markets"),
)
