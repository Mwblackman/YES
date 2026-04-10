export type Contribution = {
  factor: string;
  points: number;
};

export type TopTrade = {
  symbol: string;
  company_name: string;
  side: "long" | "short";
  horizon_min: number;
  confidence: number;
  risk_level: "low" | "medium" | "high";
  eligible: boolean;
  blocked_reason: string | null;
  entry: number;
  stop_loss: number;
  take_profit: number;
  contributions: Contribution[];
  top_positive_drivers: string[];
  confidence_reducers: string[];
  summary: string;
  dollar_volume: number;
  spread_bps: number;
  event_risk_high: boolean;
  execution_quality_score: number;
  execution_warnings: string[];
  guardrail_note: string | null;
};

export type ScoringConfig = {
  weights: Record<string, number>;
  threshold: number;
  display_max: number;
  rules: Record<string, number>;
};

export type PaperTradeRecord = {
  id: string;
  symbol: string;
  side: "long" | "short";
  entry: number;
  stop_loss: number;
  take_profit: number;
  horizon_min: number;
  setup_confidence: number;
  risk_level: string;
  opened_utc: string;
  status: "open" | "closed";
  closed_utc: string;
  exit_price: number | null;
  outcome: string;
  pnl_pct: number | null;
  setup_note: string;
  close_note: string;
};

export type PerformanceSummary = {
  days: number;
  closed_trades: number;
  open_trades: number;
  wins: number;
  losses: number;
  win_rate: number;
  avg_pnl_pct: number;
};

export type JournalEntry = {
  id: string;
  created_utc: string;
  symbol: string;
  sentiment: "calm" | "confident" | "unsure" | "stressed";
  note: string;
  linked_trade_id: string;
};

export type CoachChatResponse = {
  answer: string;
  used_model: string;
  used_fallback: boolean;
  generated_utc: string;
};
