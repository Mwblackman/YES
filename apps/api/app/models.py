from pydantic import BaseModel, Field


class FeatureVector(BaseModel):
    symbol: str
    company_name: str
    side: str = Field(pattern="^(long|short)$")
    horizon_min: int = Field(ge=1)
    price_momentum: float = Field(ge=0, le=100)
    relative_volume: float = Field(ge=0, le=100)
    volatility_quality: float = Field(ge=0, le=100)
    technical_alignment: float = Field(ge=0, le=100)
    news_sentiment: float = Field(ge=0, le=100)
    social_sentiment: float = Field(ge=0, le=100)
    community_agreement: float = Field(ge=0, le=100)
    historical_success: float = Field(ge=0, le=100)
    dollar_volume: float = Field(ge=0)
    spread_bps: float = Field(ge=0)
    halted: bool = False
    event_risk_high: bool = False
    sentiment_divergence: float = Field(ge=0, le=100, default=0)
    entry: float = Field(gt=0)
    stop_loss: float = Field(gt=0)
    take_profit: float = Field(gt=0)


class Contribution(BaseModel):
    factor: str
    points: float


class ScoredTrade(BaseModel):
    symbol: str
    company_name: str
    side: str
    horizon_min: int
    confidence: float
    risk_level: str
    eligible: bool
    blocked_reason: str | None = None
    entry: float
    stop_loss: float
    take_profit: float
    contributions: list[Contribution]
    top_positive_drivers: list[str]
    confidence_reducers: list[str]
    summary: str
    dollar_volume: float = Field(ge=0, default=0)
    spread_bps: float = Field(ge=0, default=0)
    event_risk_high: bool = False
    execution_quality_score: float = Field(ge=0, le=100, default=50)
    execution_warnings: list[str] = Field(default_factory=list)
    guardrail_note: str | None = None


class PaperTradeOpenRequest(BaseModel):
    symbol: str
    side: str = Field(pattern="^(long|short)$")
    entry: float = Field(gt=0)
    stop_loss: float = Field(gt=0)
    take_profit: float = Field(gt=0)
    horizon_min: int = Field(ge=1)
    setup_confidence: float = Field(ge=0, le=100)
    risk_level: str
    setup_note: str = ""


class PaperTradeCloseRequest(BaseModel):
    exit_price: float = Field(gt=0)
    note: str = ""


class PaperTradeSyncRequest(BaseModel):
    current_price: float = Field(gt=0)
    note: str = ""


class PaperTradeRecord(BaseModel):
    id: str
    symbol: str
    side: str
    entry: float
    stop_loss: float
    take_profit: float
    horizon_min: int
    setup_confidence: float
    risk_level: str
    opened_utc: str
    status: str
    closed_utc: str = ""
    exit_price: float | None = None
    outcome: str = "open"
    pnl_pct: float | None = None
    setup_note: str = ""
    close_note: str = ""


class JournalEntryCreateRequest(BaseModel):
    symbol: str = ""
    sentiment: str = Field(pattern="^(calm|confident|unsure|stressed)$")
    note: str = Field(min_length=3, max_length=2000)
    linked_trade_id: str = ""


class JournalEntry(BaseModel):
    id: str
    created_utc: str
    symbol: str = ""
    sentiment: str
    note: str
    linked_trade_id: str = ""


class CoachChatRequest(BaseModel):
    question: str = Field(min_length=4, max_length=3000)
    account_size: float = Field(gt=0)
    risk_per_trade_pct: float = Field(gt=0, le=10)
    max_daily_risk_pct: float = Field(gt=0, le=20)
    market_time_override: str = "auto"


class CoachChatResponse(BaseModel):
    answer: str
    used_model: str
    used_fallback: bool
    generated_utc: str
