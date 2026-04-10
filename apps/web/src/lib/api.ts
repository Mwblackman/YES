import type { CoachChatResponse, JournalEntry, PaperTradeRecord, PerformanceSummary, ScoringConfig, TopTrade } from "@/types/api";

const API_BASE_URL = process.env.NEXT_PUBLIC_API_BASE_URL ?? "http://localhost:8000";

export type MarketTimeOverride = "auto" | "premarket" | "regular" | "after-hours" | "closed";

async function getJson<T>(path: string, marketTimeOverride: MarketTimeOverride = "auto"): Promise<T> {
  const url = new URL(`${API_BASE_URL}${path}`);
  if (marketTimeOverride !== "auto") {
    url.searchParams.set("market_time_override", marketTimeOverride);
  }
  const response = await fetch(url.toString(), { cache: "no-store" });
  if (!response.ok) {
    throw new Error(`Request failed: ${path} (${response.status})`);
  }
  return (await response.json()) as T;
}

export async function fetchTopTrades(marketTimeOverride: MarketTimeOverride = "auto"): Promise<TopTrade[]> {
  return getJson<TopTrade[]>("/v1/top-trades", marketTimeOverride);
}

export async function fetchScoringConfig(): Promise<ScoringConfig> {
  return getJson<ScoringConfig>("/v1/scoring-config", "auto");
}

export async function fetchPaperTrades(): Promise<PaperTradeRecord[]> {
  return getJson<PaperTradeRecord[]>("/v1/paper-trades", "auto");
}

export async function openPaperTrade(payload: {
  symbol: string;
  side: "long" | "short";
  entry: number;
  stop_loss: number;
  take_profit: number;
  horizon_min: number;
  setup_confidence: number;
  risk_level: string;
  setup_note?: string;
}): Promise<PaperTradeRecord> {
  const response = await fetch(`${API_BASE_URL}/v1/paper-trades/open`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  if (!response.ok) throw new Error(`Failed to open paper trade (${response.status})`);
  return (await response.json()) as PaperTradeRecord;
}

export async function syncPaperTrade(tradeId: string, currentPrice: number): Promise<PaperTradeRecord> {
  const response = await fetch(`${API_BASE_URL}/v1/paper-trades/${tradeId}/sync`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ current_price: currentPrice }),
  });
  if (!response.ok) throw new Error(`Failed to sync paper trade (${response.status})`);
  return (await response.json()) as PaperTradeRecord;
}

export async function closePaperTrade(tradeId: string, exitPrice: number, note = ""): Promise<PaperTradeRecord> {
  const response = await fetch(`${API_BASE_URL}/v1/paper-trades/${tradeId}/close`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ exit_price: exitPrice, note }),
  });
  if (!response.ok) throw new Error(`Failed to close paper trade (${response.status})`);
  return (await response.json()) as PaperTradeRecord;
}

export async function fetchPerformanceSummary(days = 7): Promise<PerformanceSummary> {
  return getJson<PerformanceSummary>(`/v1/performance/summary?days=${days}`, "auto");
}

export async function fetchJournal(days = 14): Promise<JournalEntry[]> {
  return getJson<JournalEntry[]>(`/v1/journal?days=${days}`, "auto");
}

export async function createJournal(payload: {
  symbol?: string;
  sentiment: "calm" | "confident" | "unsure" | "stressed";
  note: string;
  linked_trade_id?: string;
}): Promise<JournalEntry> {
  const response = await fetch(`${API_BASE_URL}/v1/journal`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  if (!response.ok) throw new Error(`Failed to save journal entry (${response.status})`);
  return (await response.json()) as JournalEntry;
}

export async function askCoach(payload: {
  question: string;
  account_size: number;
  risk_per_trade_pct: number;
  max_daily_risk_pct: number;
  market_time_override?: MarketTimeOverride;
}): Promise<CoachChatResponse> {
  const response = await fetch(`${API_BASE_URL}/v1/coach/chat`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  if (!response.ok) throw new Error(`Coach request failed (${response.status})`);
  return (await response.json()) as CoachChatResponse;
}
