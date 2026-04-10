"use client";

import { useEffect, useMemo, useState } from "react";

import {
  askCoach,
  closePaperTrade,
  createJournal,
  fetchJournal,
  fetchPaperTrades,
  fetchPerformanceSummary,
  fetchScoringConfig,
  fetchTopTrades,
  openPaperTrade,
  syncPaperTrade,
} from "@/lib/api";
import type { MarketTimeOverride } from "@/lib/api";
import type { JournalEntry, PaperTradeRecord, PerformanceSummary, ScoringConfig, TopTrade } from "@/types/api";

const REFRESH_MS = 30_000;
const CHART_WIDTH = 280;
const CHART_HEIGHT = 60;
const CHART_PADDING = 6;

type RightTab = "overview" | "beginner" | "coach" | "news" | "community" | "journal" | "config";
type SideFilter = "all" | "long" | "short";
type StreamStatus = "connecting" | "live" | "offline";
type RecommendationStyle = "conservative" | "aggressive";
type BeginnerPlan = {
  symbol: string;
  companyName: string;
  side: "long" | "short";
  confidence: number;
  riskLevel: "low" | "medium" | "high";
  horizonMin: number;
  entry: number;
  targetPrice: number;
  stopPrice: number;
  targetPct: number;
  stopPct: number;
  riskPerShare: number;
  suggestedShares: number;
  suggestedPositionValue: number;
  riskBudgetPerTrade: number;
  maxConcurrentPositions: number;
  action: string;
  reason: string;
};
type FearGreed = {
  score: number;
  label: "Extreme Fear" | "Fear" | "Neutral" | "Greed" | "Extreme Greed";
};
type JournalSentiment = "calm" | "confident" | "unsure" | "stressed";
type CoachMessage = {
  role: "user" | "assistant";
  content: string;
  meta?: string;
};

export function TradingDashboard() {
  const [trades, setTrades] = useState<TopTrade[]>([]);
  const [config, setConfig] = useState<ScoringConfig | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [lastUpdated, setLastUpdated] = useState<string>("-");
  const [activeTab, setActiveTab] = useState<RightTab>("overview");
  const [marketTimeOverride, setMarketTimeOverride] = useState<MarketTimeOverride>("auto");
  const [recommendationStyle, setRecommendationStyle] = useState<RecommendationStyle>("conservative");
  const [sideFilter, setSideFilter] = useState<SideFilter>("all");
  const [focusSymbol, setFocusSymbol] = useState<string | null>(null);
  const [selectedTrade, setSelectedTrade] = useState<TopTrade | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [streamStatus, setStreamStatus] = useState<StreamStatus>("connecting");
  const [feedMode, setFeedMode] = useState<string>("live");
  const [feedReason, setFeedReason] = useState<string>("");
  const [marketSession, setMarketSession] = useState<string>("regular");
  const [paperTrades, setPaperTrades] = useState<PaperTradeRecord[]>([]);
  const [performance, setPerformance] = useState<PerformanceSummary | null>(null);
  const [journalEntries, setJournalEntries] = useState<JournalEntry[]>([]);
  const [accountSize, setAccountSize] = useState<number>(10000);
  const [riskPerTradePct, setRiskPerTradePct] = useState<number>(1);
  const [maxDailyRiskPct, setMaxDailyRiskPct] = useState<number>(3);
  const [journalNote, setJournalNote] = useState<string>("");
  const [journalSentiment, setJournalSentiment] = useState<JournalSentiment>("calm");
  const [coachQuestion, setCoachQuestion] = useState<string>("");
  const [coachLoading, setCoachLoading] = useState<boolean>(false);
  const [coachMessages, setCoachMessages] = useState<CoachMessage[]>([
    {
      role: "assistant",
      content:
        "I am your AI Trading Coach. Ask me about position sizing, expected return ranges, and safer next moves based on your account.",
    },
  ]);

  useEffect(() => {
    let mounted = true;

    const load = async () => {
      try {
        const [tradeData, configData, paperData, summaryData, journalData] = await Promise.all([
          fetchTopTrades(marketTimeOverride),
          fetchScoringConfig(),
          fetchPaperTrades(),
          fetchPerformanceSummary(7),
          fetchJournal(14),
        ]);
        if (!mounted) return;
        setTrades(tradeData);
        setConfig(configData);
        setPaperTrades(paperData);
        setPerformance(summaryData);
        setJournalEntries(journalData);
        setLastUpdated(new Date().toLocaleTimeString());
        setError(null);
      } catch (err) {
        if (!mounted) return;
        setTrades(DEMO_TRADES);
        setConfig(DEMO_CONFIG);
        setPaperTrades([]);
        setPerformance(null);
        setJournalEntries([]);
        setLastUpdated(`${new Date().toLocaleTimeString()} (demo mode)`);
        setError(
          `API unavailable. Showing demo data. ${err instanceof Error ? err.message : "Request failed."}`,
        );
      } finally {
        if (mounted) setLoading(false);
      }
    };

    void load();
    const interval = setInterval(() => void load(), REFRESH_MS);
    return () => {
      mounted = false;
      clearInterval(interval);
    };
  }, [marketTimeOverride]);

  useEffect(() => {
    let isMounted = true;
    let socket: WebSocket | null = null;
    let reconnectTimeout: ReturnType<typeof setTimeout> | null = null;

    const connect = () => {
      if (!isMounted) return;
      setStreamStatus("connecting");
      socket = new WebSocket(buildWsUrl(marketTimeOverride));

      socket.onopen = () => {
        if (!isMounted) return;
        setStreamStatus("live");
      };

      socket.onmessage = (event) => {
        if (!isMounted) return;
        try {
          const payload = JSON.parse(event.data) as {
            type: string;
            data?: TopTrade[];
            timestamp?: string;
            market_session?: string;
            mode?: string;
            reason?: string;
          };
          if (payload.type === "top_trades" && payload.data) {
            setTrades(payload.data);
            if (payload.timestamp) {
              const ts = new Date(payload.timestamp);
              setLastUpdated(`${ts.toLocaleTimeString()} (stream)`);
            }
            if (payload.market_session) setMarketSession(payload.market_session);
            if (payload.mode) setFeedMode(payload.mode);
            if (payload.reason) setFeedReason(payload.reason);
            setError(null);
            setStreamStatus("live");
          }
          if (payload.type === "error") {
            setStreamStatus("offline");
          }
        } catch {
          setStreamStatus("offline");
        }
      };

      socket.onerror = () => {
        if (!isMounted) return;
        setStreamStatus("offline");
      };

      socket.onclose = () => {
        if (!isMounted) return;
        setStreamStatus("offline");
        reconnectTimeout = setTimeout(connect, 3000);
      };
    };

    connect();
    return () => {
      isMounted = false;
      if (reconnectTimeout) clearTimeout(reconnectTimeout);
      if (socket && socket.readyState === WebSocket.OPEN) socket.close();
    };
  }, [marketTimeOverride]);

  useEffect(() => {
    if (!toast) return;
    const timeout = setTimeout(() => setToast(null), 2600);
    return () => clearTimeout(timeout);
  }, [toast]);

  useEffect(() => {
    if (streamStatus !== "offline") return;
    const interval = setInterval(() => {
      setTrades((prev) => evolveTrades(prev));
      setLastUpdated(`${new Date().toLocaleTimeString()} (live demo)`);
    }, 4000);
    return () => clearInterval(interval);
  }, [streamStatus]);

  const filteredTrades = useMemo(() => {
    return trades.filter((trade) => {
      if (sideFilter !== "all" && trade.side !== sideFilter) return false;
      if (focusSymbol && trade.symbol !== focusSymbol) return false;
      return true;
    });
  }, [trades, sideFilter, focusSymbol]);

  const riskCounts = useMemo(() => {
    return filteredTrades.reduce(
      (acc, trade) => {
        acc[trade.risk_level] += 1;
        return acc;
      },
      { low: 0, medium: 0, high: 0 },
    );
  }, [filteredTrades]);

  const topTrade = filteredTrades[0] ?? null;
  const beginnerPlans = useMemo(
    () => buildBeginnerPlans(filteredTrades, recommendationStyle, accountSize, riskPerTradePct, maxDailyRiskPct),
    [filteredTrades, recommendationStyle, accountSize, riskPerTradePct, maxDailyRiskPct],
  );
  const fearGreed = useMemo(() => computeFearGreed(filteredTrades), [filteredTrades]);
  const openPaperTrades = useMemo(() => paperTrades.filter((trade) => trade.status === "open"), [paperTrades]);

  useEffect(() => {
    if (openPaperTrades.length === 0) return;
    let cancelled = false;

    const syncOpenTrades = async () => {
      try {
        const symbolToPrice = new Map(trades.map((trade) => [trade.symbol, trade.entry]));
        const syncResults = await Promise.all(
          openPaperTrades.map(async (paperTrade) => {
            const latest = symbolToPrice.get(paperTrade.symbol);
            if (!latest) return;
            return syncPaperTrade(paperTrade.id, latest);
          }),
        );
        const changed = syncResults.some((result) => result && result.status === "closed");
        if (!changed) return;
        if (cancelled) return;
        const [paperData, summaryData] = await Promise.all([fetchPaperTrades(), fetchPerformanceSummary(7)]);
        if (cancelled) return;
        setPaperTrades(paperData);
        setPerformance(summaryData);
      } catch {
        // non-blocking best-effort sync
      }
    };

    void syncOpenTrades();
    return () => {
      cancelled = true;
    };
  }, [trades, openPaperTrades]);

  const handleOpenPaperTrade = async (trade: TopTrade) => {
    try {
      const created = await openPaperTrade({
        symbol: trade.symbol,
        side: trade.side,
        entry: trade.entry,
        stop_loss: trade.stop_loss,
        take_profit: trade.take_profit,
        horizon_min: trade.horizon_min,
        setup_confidence: trade.confidence,
        risk_level: trade.risk_level,
        setup_note: `Opened from YES dashboard (${recommendationStyle}).`,
      });
      setToast(`Paper trade opened for ${created.symbol} (#${created.id})`);
      const [paperData, summaryData] = await Promise.all([fetchPaperTrades(), fetchPerformanceSummary(7)]);
      setPaperTrades(paperData);
      setPerformance(summaryData);
    } catch (err) {
      setToast(`Could not open paper trade: ${err instanceof Error ? err.message : "Unknown error"}`);
    }
  };

  const handleClosePaperTrade = async (paperTrade: PaperTradeRecord) => {
    try {
      const matching = trades.find((trade) => trade.symbol === paperTrade.symbol);
      const exitPrice = matching?.entry ?? paperTrade.entry;
      await closePaperTrade(paperTrade.id, exitPrice, "Closed from dashboard review tab.");
      const [paperData, summaryData] = await Promise.all([fetchPaperTrades(), fetchPerformanceSummary(7)]);
      setPaperTrades(paperData);
      setPerformance(summaryData);
      setToast(`Closed paper trade #${paperTrade.id}`);
    } catch (err) {
      setToast(`Could not close paper trade: ${err instanceof Error ? err.message : "Unknown error"}`);
    }
  };

  const handleSaveJournal = async () => {
    if (journalNote.trim().length < 3) {
      setToast("Journal note is too short.");
      return;
    }
    try {
      await createJournal({
        symbol: selectedTrade?.symbol ?? "",
        sentiment: journalSentiment,
        note: journalNote.trim(),
        linked_trade_id: openPaperTrades[0]?.id ?? "",
      });
      const entries = await fetchJournal(14);
      setJournalEntries(entries);
      setJournalNote("");
      setToast("Journal entry saved.");
    } catch (err) {
      setToast(`Could not save journal: ${err instanceof Error ? err.message : "Unknown error"}`);
    }
  };

  const handleAskCoach = async () => {
    const question = coachQuestion.trim();
    if (question.length < 4) {
      setToast("Ask a longer question so Coach can help.");
      return;
    }
    setCoachQuestion("");
    setCoachLoading(true);
    setCoachMessages((prev) => [...prev, { role: "user", content: question }]);
    try {
      const reply = await askCoach({
        question,
        account_size: accountSize,
        risk_per_trade_pct: riskPerTradePct,
        max_daily_risk_pct: maxDailyRiskPct,
        market_time_override: marketTimeOverride,
      });
      const meta = `${reply.used_fallback ? "Fallback coach" : reply.used_model} • ${new Date(reply.generated_utc).toLocaleTimeString()}`;
      setCoachMessages((prev) => [...prev, { role: "assistant", content: reply.answer, meta }]);
    } catch (err) {
      setCoachMessages((prev) => [
        ...prev,
        {
          role: "assistant",
          content: `I could not answer right now. ${err instanceof Error ? err.message : "Please try again."}`,
        },
      ]);
    } finally {
      setCoachLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-[radial-gradient(circle_at_15%_0%,#203c55_0%,#0d1524_40%,#070a12_100%)] text-slate-100">
      <div className="mx-auto grid min-h-screen max-w-[1650px] grid-cols-1 gap-4 p-4 xl:grid-cols-[280px_1fr_350px]">
        <aside className="rounded-xl border border-slate-700/70 bg-slate-900/70 p-4 backdrop-blur">
          <h2 className="font-[var(--font-space-grotesk)] text-lg font-semibold tracking-wide">Watchlist</h2>
          <div className="mt-3 space-y-2 font-[var(--font-ibm-plex-mono)] text-sm">
            {["TSLA", "NVDA", "AAPL", "MSFT", "AMD"].map((symbol) => (
              <button
                key={symbol}
                type="button"
                onClick={() => setFocusSymbol((prev) => (prev === symbol ? null : symbol))}
                className={`w-full rounded-md border px-3 py-2 text-left transition ${
                  focusSymbol === symbol
                    ? "border-cyan-400 bg-cyan-500/20 text-cyan-100"
                    : "border-slate-700/70 bg-slate-950/60 hover:border-slate-500"
                }`}
              >
                {symbol}
              </button>
            ))}
          </div>
          <div className="mt-5 rounded-md border border-cyan-500/30 bg-cyan-500/10 p-3 text-xs text-cyan-200">
            Live refresh every 30 seconds
          </div>
          <div className="mt-4 rounded-md border border-slate-700/70 bg-slate-950/60 p-3 text-xs text-slate-300">
            <p>Risk mix</p>
            <p className="mt-1">Low: {riskCounts.low}</p>
            <p>Medium: {riskCounts.medium}</p>
            <p>High: {riskCounts.high}</p>
          </div>
          <div className="mt-4 rounded-md border border-slate-700/70 bg-slate-950/60 p-3 text-xs text-slate-300">
            <p>Fear & Greed Gauge</p>
            <div className="mt-2 h-2 w-full overflow-hidden rounded bg-slate-800">
              <div
                className="h-full bg-[linear-gradient(90deg,#dc2626_0%,#f59e0b_35%,#a3e635_65%,#22c55e_100%)]"
                style={{ width: `${fearGreed.score}%` }}
              />
            </div>
            <p className="mt-2">
              {fearGreed.label} ({fearGreed.score}/100)
            </p>
          </div>
          <div className="mt-4 flex gap-2">
            <FilterButton
              label="All"
              active={sideFilter === "all"}
              onClick={() => setSideFilter("all")}
            />
            <FilterButton
              label="Long"
              active={sideFilter === "long"}
              onClick={() => setSideFilter("long")}
            />
            <FilterButton
              label="Short"
              active={sideFilter === "short"}
              onClick={() => setSideFilter("short")}
            />
          </div>
        </aside>

        <main className="rounded-xl border border-slate-700/70 bg-slate-900/70 p-4 backdrop-blur">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h1 className="font-[var(--font-space-grotesk)] text-2xl font-bold tracking-tight">
                Top Trade Opportunities
              </h1>
              <p className="font-[var(--font-ibm-plex-mono)] text-xs text-slate-300">
                Session: {marketSession} | Feed: {feedMode} | Last update: {lastUpdated}
              </p>
            </div>
            <div className="flex items-center gap-2">
              <div
                className={`rounded-md border px-3 py-1 text-xs ${
                  streamStatus === "live"
                    ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-200"
                    : streamStatus === "connecting"
                      ? "border-amber-500/40 bg-amber-500/10 text-amber-200"
                      : "border-rose-500/40 bg-rose-500/10 text-rose-200"
                }`}
              >
                Stream: {streamStatus}
              </div>
              <SessionButton
                label="Auto"
                active={marketTimeOverride === "auto"}
                onClick={() => setMarketTimeOverride("auto")}
              />
              <SessionButton
                label="Premarket"
                active={marketTimeOverride === "premarket"}
                onClick={() => setMarketTimeOverride("premarket")}
              />
              <SessionButton
                label="Regular"
                active={marketTimeOverride === "regular"}
                onClick={() => setMarketTimeOverride("regular")}
              />
              <SessionButton
                label="After Hours"
                active={marketTimeOverride === "after-hours"}
                onClick={() => setMarketTimeOverride("after-hours")}
              />
              <SessionButton
                label="Closed"
                active={marketTimeOverride === "closed"}
                onClick={() => setMarketTimeOverride("closed")}
              />
            </div>
          </div>

          <div className="mb-3 grid grid-cols-1 gap-2 md:grid-cols-3">
            <StatCard title="Signals Shown" value={String(filteredTrades.length)} tone="cyan" />
            <StatCard
              title="Avg Confidence"
              value={`${averageConfidence(filteredTrades).toFixed(1)}%`}
              tone="emerald"
            />
            <StatCard
              title="Top Symbol"
              value={topTrade ? topTrade.symbol : "-"}
              tone="amber"
            />
          </div>

          {loading ? <p className="text-sm text-slate-300">Loading dashboard...</p> : null}
          {error ? (
            <p className="mb-3 rounded-md border border-rose-500/40 bg-rose-500/10 p-3 text-sm text-rose-200">
              {error}
            </p>
          ) : null}
          {feedReason ? (
            <p className="mb-3 rounded-md border border-cyan-500/40 bg-cyan-500/10 p-3 text-sm text-cyan-100">
              {feedReason}
            </p>
          ) : null}

          <div className="grid grid-cols-1 gap-3 2xl:grid-cols-2">
            {filteredTrades.map((trade) => (
              <TradeCard
                key={`${trade.symbol}-${trade.side}-${trade.horizon_min}`}
                trade={trade}
                onAction={(message) => setToast(message)}
                onSelect={() => setSelectedTrade(trade)}
                onPaperTrade={() => void handleOpenPaperTrade(trade)}
              />
            ))}
          </div>
          {!loading && filteredTrades.length === 0 ? (
            <p className="mt-3 rounded-md border border-amber-500/40 bg-amber-500/10 p-3 text-sm text-amber-200">
              No trades for this filter right now. Try `All` or clear watchlist focus.
            </p>
          ) : null}
        </main>

        <aside className="rounded-xl border border-slate-700/70 bg-slate-900/70 p-4 backdrop-blur">
          <h2 className="font-[var(--font-space-grotesk)] text-lg font-semibold">Live Panel</h2>
          <div className="mt-3 flex flex-wrap gap-2">
            <TabButton label="Overview" active={activeTab === "overview"} onClick={() => setActiveTab("overview")} />
            <TabButton label="Beginner" active={activeTab === "beginner"} onClick={() => setActiveTab("beginner")} />
            <TabButton label="Coach" active={activeTab === "coach"} onClick={() => setActiveTab("coach")} />
            <TabButton label="News" active={activeTab === "news"} onClick={() => setActiveTab("news")} />
            <TabButton label="Community" active={activeTab === "community"} onClick={() => setActiveTab("community")} />
            <TabButton label="Review" active={activeTab === "journal"} onClick={() => setActiveTab("journal")} />
            <TabButton label="Config" active={activeTab === "config"} onClick={() => setActiveTab("config")} />
          </div>

          <div className="mt-4 rounded-lg border border-slate-700/70 bg-slate-950/70 p-3">
            {activeTab === "overview" ? (
              <OverviewTab selectedTrade={selectedTrade ?? topTrade} />
            ) : null}
            {activeTab === "beginner" ? (
              <BeginnerTab
                plans={beginnerPlans}
                marketSession={marketSession}
                styleMode={recommendationStyle}
                onStyleChange={setRecommendationStyle}
                accountSize={accountSize}
                riskPerTradePct={riskPerTradePct}
                maxDailyRiskPct={maxDailyRiskPct}
                onAccountSizeChange={setAccountSize}
                onRiskPerTradeChange={setRiskPerTradePct}
                onMaxDailyRiskChange={setMaxDailyRiskPct}
              />
            ) : null}
            {activeTab === "coach" ? (
              <CoachTab
                messages={coachMessages}
                question={coachQuestion}
                loading={coachLoading}
                onQuestionChange={setCoachQuestion}
                onAsk={handleAskCoach}
              />
            ) : null}
            {activeTab === "news" ? <NewsTab selectedTrade={selectedTrade ?? topTrade} /> : null}
            {activeTab === "community" ? (
              <CommunityTab selectedTrade={selectedTrade ?? topTrade} />
            ) : null}
            {activeTab === "journal" ? (
              <JournalTab
                performance={performance}
                openTrades={openPaperTrades}
                journalEntries={journalEntries}
                journalNote={journalNote}
                journalSentiment={journalSentiment}
                onJournalNoteChange={setJournalNote}
                onJournalSentimentChange={setJournalSentiment}
                onSaveJournal={handleSaveJournal}
                onClosePaperTrade={(trade) => void handleClosePaperTrade(trade)}
              />
            ) : null}
            {activeTab === "config" ? <ConfigTab config={config} /> : null}
          </div>
        </aside>
      </div>

      {selectedTrade ? (
        <section className="sticky bottom-3 mx-auto w-[min(1400px,96vw)] rounded-xl border border-slate-700/70 bg-slate-900/95 p-4 backdrop-blur">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="font-[var(--font-space-grotesk)] text-lg font-semibold">
              Selected: {selectedTrade.symbol} ({selectedTrade.side.toUpperCase()})
            </h3>
            <button
              type="button"
              onClick={() => setSelectedTrade(null)}
              className="rounded-md border border-slate-600 px-3 py-1 text-xs hover:border-slate-400"
            >
              Close
            </button>
          </div>
          <p className="mt-2 text-sm text-slate-300">{selectedTrade.summary}</p>
        </section>
      ) : null}

      {toast ? (
        <div className="fixed bottom-4 right-4 rounded-md border border-cyan-400/40 bg-cyan-500/20 px-4 py-2 text-sm text-cyan-100 shadow-lg">
          {toast}
        </div>
      ) : null}
    </div>
  );
}

function TradeCard({
  trade,
  onAction,
  onSelect,
  onPaperTrade,
}: {
  trade: TopTrade;
  onAction: (message: string) => void;
  onSelect: () => void;
  onPaperTrade: () => void;
}) {
  const series = useMemo(
    () => buildConfidenceSeries(trade.symbol, trade.confidence),
    [trade.symbol, trade.confidence],
  );
  const delta = Number((series[series.length - 1] - series[0]).toFixed(2));
  const points = toSparklinePoints(series, CHART_WIDTH, CHART_HEIGHT, CHART_PADDING);
  const trendUp = delta >= 0;

  return (
    <article className="rounded-lg border border-slate-700/80 bg-[linear-gradient(170deg,#0f172a_0%,#0b1222_100%)] p-4 shadow-[0_10px_35px_-20px_rgba(8,145,178,0.7)]">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h3 className="font-[var(--font-space-grotesk)] text-xl font-semibold">{trade.symbol}</h3>
          <p className="text-xs text-slate-400">{trade.company_name}</p>
        </div>
        <span
          className={`rounded px-2 py-1 text-xs font-semibold ${
            trade.side === "long" ? "bg-emerald-500/20 text-emerald-200" : "bg-rose-500/20 text-rose-200"
          }`}
        >
          {trade.side.toUpperCase()}
        </span>
      </div>

      <div className="mt-3 grid grid-cols-2 gap-2 text-sm">
        <p>Confidence: {trade.confidence}%</p>
        <p>Horizon: {trade.horizon_min}m</p>
        <p>Entry: {trade.entry}</p>
        <p>Stop: {trade.stop_loss}</p>
        <p>Take Profit: {trade.take_profit}</p>
        <p>Risk: {trade.risk_level}</p>
      </div>

      <div className="mt-3 rounded-md border border-slate-700/70 bg-slate-900/70 p-3">
        <div className="mb-2 flex items-center justify-between">
          <p className="text-xs uppercase tracking-wide text-slate-400">Confidence Trend (Mock)</p>
          <span className={`text-xs font-semibold ${trendUp ? "text-emerald-300" : "text-rose-300"}`}>
            {trendUp ? "+" : ""}
            {delta}%
          </span>
        </div>
        <svg
          width="100%"
          viewBox={`0 0 ${CHART_WIDTH} ${CHART_HEIGHT}`}
          className="h-[60px] w-full rounded bg-slate-950/70"
          preserveAspectRatio="none"
          role="img"
          aria-label={`${trade.symbol} confidence trend chart`}
        >
          <polyline
            points={points}
            fill="none"
            stroke={trendUp ? "#22c55e" : "#f43f5e"}
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      </div>

      <div className="mt-3 rounded-md border border-slate-700/70 bg-slate-900/70 p-3">
        <p className="text-xs uppercase tracking-wide text-slate-400">Why this trade</p>
        <ul className="mt-2 space-y-1 text-sm text-slate-200">
          {trade.top_positive_drivers.slice(0, 3).map((reason) => (
            <li key={reason}>{reason}</li>
          ))}
        </ul>
      </div>
      <div className="mt-3 rounded-md border border-slate-700/70 bg-slate-900/70 p-3 text-xs text-slate-300">
        <p>
          Execution Quality: <span className="font-semibold text-cyan-200">{trade.execution_quality_score.toFixed(1)}/100</span>
        </p>
        {trade.execution_warnings.length > 0 ? (
          <ul className="mt-2 space-y-1">
            {trade.execution_warnings.slice(0, 2).map((warning) => (
              <li key={warning}>{warning}</li>
            ))}
          </ul>
        ) : (
          <p className="mt-1 text-emerald-200">No major execution warnings.</p>
        )}
        {trade.guardrail_note ? <p className="mt-2 text-amber-200">{trade.guardrail_note}</p> : null}
      </div>

      <div className="mt-3 flex flex-wrap gap-2">
        <ActionButton label="View Details" onClick={onSelect} />
        <ActionButton
          label="Set Alert"
          onClick={() => onAction(`Alert armed for ${trade.symbol} near ${trade.entry}`)}
        />
        <ActionButton
          label="Paper Trade"
          onClick={onPaperTrade}
        />
      </div>
    </article>
  );
}

function OverviewTab({ selectedTrade }: { selectedTrade: TopTrade | null }) {
  if (!selectedTrade) {
    return <p className="text-sm text-slate-300">Pick a trade card to see overview details.</p>;
  }
  return (
    <div className="space-y-2 text-sm">
      <p className="text-cyan-200">Focused symbol: {selectedTrade.symbol}</p>
      <p>Confidence: {selectedTrade.confidence}%</p>
      <p>Direction: {selectedTrade.side.toUpperCase()}</p>
      <p>Entry/Stop/TP: {selectedTrade.entry} / {selectedTrade.stop_loss} / {selectedTrade.take_profit}</p>
      <p className="text-slate-300">{selectedTrade.summary}</p>
    </div>
  );
}

function BeginnerTab({
  plans,
  marketSession,
  styleMode,
  onStyleChange,
  accountSize,
  riskPerTradePct,
  maxDailyRiskPct,
  onAccountSizeChange,
  onRiskPerTradeChange,
  onMaxDailyRiskChange,
}: {
  plans: BeginnerPlan[];
  marketSession: string;
  styleMode: RecommendationStyle;
  onStyleChange: (value: RecommendationStyle) => void;
  accountSize: number;
  riskPerTradePct: number;
  maxDailyRiskPct: number;
  onAccountSizeChange: (value: number) => void;
  onRiskPerTradeChange: (value: number) => void;
  onMaxDailyRiskChange: (value: number) => void;
}) {
  if (plans.length === 0) {
    return (
      <p className="text-sm text-slate-300">
        No beginner-ready setups right now. We only show plans when confidence and risk controls are conservative.
      </p>
    );
  }

  return (
    <div className="space-y-3 text-sm">
      <p className="rounded-md border border-emerald-500/40 bg-emerald-500/10 p-2 text-emerald-100">
        Use conservative for higher consistency. Use aggressive to surface higher-risk, higher-momentum setups.
      </p>
      <div className="flex flex-wrap gap-2">
        <SessionButton
          label="Conservative"
          active={styleMode === "conservative"}
          onClick={() => onStyleChange("conservative")}
        />
        <SessionButton
          label="Aggressive"
          active={styleMode === "aggressive"}
          onClick={() => onStyleChange("aggressive")}
        />
      </div>
      <div className="grid grid-cols-3 gap-2 rounded-md border border-slate-700/70 bg-slate-900/70 p-2 text-xs">
        <label className="space-y-1">
          <span>Account $</span>
          <input
            type="number"
            min={1000}
            value={accountSize}
            onChange={(event) => onAccountSizeChange(Number(event.target.value || 0))}
            className="w-full rounded border border-slate-600 bg-slate-950 px-2 py-1"
          />
        </label>
        <label className="space-y-1">
          <span>Risk/Trade %</span>
          <input
            type="number"
            step="0.1"
            min={0.2}
            max={5}
            value={riskPerTradePct}
            onChange={(event) => onRiskPerTradeChange(Number(event.target.value || 0))}
            className="w-full rounded border border-slate-600 bg-slate-950 px-2 py-1"
          />
        </label>
        <label className="space-y-1">
          <span>Max Daily Risk %</span>
          <input
            type="number"
            step="0.1"
            min={1}
            max={10}
            value={maxDailyRiskPct}
            onChange={(event) => onMaxDailyRiskChange(Number(event.target.value || 0))}
            className="w-full rounded border border-slate-600 bg-slate-950 px-2 py-1"
          />
        </label>
      </div>
      <p className="text-xs text-slate-400">Current session: {marketSession}</p>
      {plans.map((plan) => (
        <div key={`${plan.symbol}-${plan.side}`} className="rounded-md border border-slate-700/70 bg-slate-900/70 p-3">
          <p className="font-semibold text-cyan-200">
            {plan.action} {plan.symbol} ({plan.side.toUpperCase()})
          </p>
          <p className="text-xs text-slate-400">{plan.companyName}</p>
          <div className="mt-2 grid grid-cols-2 gap-2 text-xs">
            <p>Entry: {plan.entry.toFixed(2)}</p>
            <p>Confidence: {plan.confidence.toFixed(1)}%</p>
            <p>
              Target: {plan.targetPrice.toFixed(2)} ({plan.targetPct.toFixed(2)}%)
            </p>
            <p>
              Stop: {plan.stopPrice.toFixed(2)} ({plan.stopPct.toFixed(2)}%)
            </p>
            <p>Risk: {plan.riskLevel}</p>
            <p>Horizon: {plan.horizonMin}m</p>
            <p>Risk/Share: ${plan.riskPerShare.toFixed(2)}</p>
            <p>Risk Budget: ${plan.riskBudgetPerTrade.toFixed(0)}</p>
            <p>Suggested Shares: {plan.suggestedShares}</p>
            <p>Position Value: ${plan.suggestedPositionValue.toFixed(0)}</p>
            <p>Max Concurrent: {plan.maxConcurrentPositions}</p>
          </div>
          <p className="mt-2 text-xs text-slate-300">{plan.reason}</p>
        </div>
      ))}
      <p className="text-xs text-slate-400">
        Educational guidance only. Always size positions carefully and follow your own risk rules.
      </p>
    </div>
  );
}

function JournalTab({
  performance,
  openTrades,
  journalEntries,
  journalNote,
  journalSentiment,
  onJournalNoteChange,
  onJournalSentimentChange,
  onSaveJournal,
  onClosePaperTrade,
}: {
  performance: PerformanceSummary | null;
  openTrades: PaperTradeRecord[];
  journalEntries: JournalEntry[];
  journalNote: string;
  journalSentiment: JournalSentiment;
  onJournalNoteChange: (value: string) => void;
  onJournalSentimentChange: (value: JournalSentiment) => void;
  onSaveJournal: () => void;
  onClosePaperTrade: (trade: PaperTradeRecord) => void;
}) {
  return (
    <div className="space-y-3 text-sm">
      <div className="rounded-md border border-cyan-500/40 bg-cyan-500/10 p-2 text-xs text-cyan-100">
        Weekly review helps tune the model and your behavior. Log what you saw, what you did, and what happened.
      </div>
      {performance ? (
        <div className="grid grid-cols-2 gap-2 text-xs">
          <p>Closed (7d): {performance.closed_trades}</p>
          <p>Win Rate: {performance.win_rate}%</p>
          <p>Avg PnL: {performance.avg_pnl_pct}%</p>
          <p>Open Trades: {performance.open_trades}</p>
        </div>
      ) : null}
      <div className="space-y-2 rounded-md border border-slate-700/70 bg-slate-900/70 p-2">
        <p className="text-xs uppercase tracking-wide text-slate-400">Open Paper Trades</p>
        {openTrades.length === 0 ? <p className="text-xs text-slate-400">No open paper trades.</p> : null}
        {openTrades.map((trade) => (
          <div key={trade.id} className="rounded border border-slate-700 p-2 text-xs">
            <p>
              #{trade.id} {trade.symbol} {trade.side.toUpperCase()} @ {trade.entry.toFixed(2)}
            </p>
            <p>
              TP {trade.take_profit.toFixed(2)} | SL {trade.stop_loss.toFixed(2)} | Horizon {trade.horizon_min}m
            </p>
            <button
              type="button"
              onClick={() => onClosePaperTrade(trade)}
              className="mt-1 rounded border border-slate-600 px-2 py-1 hover:border-cyan-400"
            >
              Close Now
            </button>
          </div>
        ))}
      </div>
      <div className="space-y-2 rounded-md border border-slate-700/70 bg-slate-900/70 p-2">
        <p className="text-xs uppercase tracking-wide text-slate-400">Trade Journal</p>
        <div className="flex gap-2">
          {(["calm", "confident", "unsure", "stressed"] as JournalSentiment[]).map((sentiment) => (
            <SessionButton
              key={sentiment}
              label={sentiment}
              active={journalSentiment === sentiment}
              onClick={() => onJournalSentimentChange(sentiment)}
            />
          ))}
        </div>
        <textarea
          value={journalNote}
          onChange={(event) => onJournalNoteChange(event.target.value)}
          placeholder="What was your plan? What did you feel? What would you do differently next time?"
          className="h-20 w-full rounded border border-slate-600 bg-slate-950 p-2 text-xs"
        />
        <button
          type="button"
          onClick={onSaveJournal}
          className="rounded border border-slate-600 px-2 py-1 text-xs hover:border-cyan-400"
        >
          Save Journal Entry
        </button>
      </div>
      <div className="space-y-1 text-xs">
        <p className="uppercase tracking-wide text-slate-400">Recent Journal Entries</p>
        {journalEntries.slice(0, 4).map((entry) => (
          <p key={entry.id} className="rounded border border-slate-700 bg-slate-900/70 p-2 text-slate-300">
            [{entry.sentiment}] {entry.note}
          </p>
        ))}
      </div>
    </div>
  );
}

function CoachTab({
  messages,
  question,
  loading,
  onQuestionChange,
  onAsk,
}: {
  messages: CoachMessage[];
  question: string;
  loading: boolean;
  onQuestionChange: (value: string) => void;
  onAsk: () => void;
}) {
  return (
    <div className="space-y-3 text-sm">
      <p className="rounded-md border border-cyan-500/40 bg-cyan-500/10 p-2 text-xs text-cyan-100">
        Coach provides educational guidance with ranges and risk controls. No guaranteed outcomes.
      </p>
      <div className="max-h-72 space-y-2 overflow-y-auto rounded-md border border-slate-700/70 bg-slate-900/70 p-2">
        {messages.map((message, index) => (
          <div
            key={`${message.role}-${index}`}
            className={`rounded-md border p-2 text-xs ${
              message.role === "assistant"
                ? "border-cyan-500/30 bg-cyan-500/10 text-cyan-50"
                : "border-slate-600 bg-slate-950/70 text-slate-200"
            }`}
          >
            <p className="whitespace-pre-wrap">{message.content}</p>
            {message.meta ? <p className="mt-1 text-[10px] text-slate-300">{message.meta}</p> : null}
          </div>
        ))}
        {loading ? <p className="text-xs text-slate-300">Coach is thinking...</p> : null}
      </div>
      <div className="space-y-2">
        <textarea
          value={question}
          onChange={(event) => onQuestionChange(event.target.value)}
          placeholder="Example: With $10,000, what are my best moves right now and what return range should I expect by horizon?"
          className="h-20 w-full rounded border border-slate-600 bg-slate-950 p-2 text-xs"
        />
        <button
          type="button"
          onClick={onAsk}
          disabled={loading}
          className="rounded border border-slate-600 px-3 py-1 text-xs hover:border-cyan-400 disabled:opacity-60"
        >
          {loading ? "Asking..." : "Ask Coach"}
        </button>
      </div>
    </div>
  );
}

function NewsTab({ selectedTrade }: { selectedTrade: TopTrade | null }) {
  if (!selectedTrade) {
    return <p className="text-sm text-slate-300">No symbol selected.</p>;
  }
  return (
    <div className="space-y-3 text-sm">
      <p className="text-cyan-200">{selectedTrade.symbol} - Market Headlines</p>
      {[
        "Earnings chatter increases intraday volatility expectations.",
        "Options flow shows elevated directional bias.",
        "Sector peers confirming similar momentum pattern.",
      ].map((headline) => (
        <p key={headline} className="rounded-md border border-slate-700/70 bg-slate-900/70 p-2 text-slate-300">
          {headline}
        </p>
      ))}
    </div>
  );
}

function CommunityTab({ selectedTrade }: { selectedTrade: TopTrade | null }) {
  if (!selectedTrade) {
    return <p className="text-sm text-slate-300">No symbol selected.</p>;
  }
  return (
    <div className="space-y-2 text-sm">
      <p className="text-cyan-200">Community Pulse: {selectedTrade.symbol}</p>
      <p className="rounded-md border border-slate-700/70 bg-slate-900/70 p-2 text-slate-300">
        14 traders agree with this setup in the last 20 minutes.
      </p>
      <p className="rounded-md border border-slate-700/70 bg-slate-900/70 p-2 text-slate-300">
        Consistency-weighted sentiment: moderately supportive.
      </p>
    </div>
  );
}

function ConfigTab({ config }: { config: ScoringConfig | null }) {
  if (!config) return <p className="text-sm text-slate-300">Loading config...</p>;
  return (
    <div className="space-y-4 text-sm">
      <section>
        <h3 className="text-xs uppercase tracking-wide text-slate-400">Weights</h3>
        <div className="mt-2 space-y-1 font-[var(--font-ibm-plex-mono)] text-xs">
          {Object.entries(config.weights).map(([name, value]) => (
            <p key={name}>
              {name}: {value}
            </p>
          ))}
        </div>
      </section>
      <section>
        <h3 className="text-xs uppercase tracking-wide text-slate-400">Rules</h3>
        <div className="mt-2 space-y-1 font-[var(--font-ibm-plex-mono)] text-xs">
          {Object.entries(config.rules).map(([name, value]) => (
            <p key={name}>
              {name}: {value}
            </p>
          ))}
        </div>
      </section>
    </div>
  );
}

function SessionButton({
  label,
  active,
  onClick,
}: {
  label: string;
  active: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`rounded-md border px-3 py-1 text-xs transition ${
        active ? "border-cyan-400 bg-cyan-500/20 text-cyan-100" : "border-slate-600 hover:border-slate-400"
      }`}
    >
      {label}
    </button>
  );
}

function FilterButton({
  label,
  active,
  onClick,
}: {
  label: string;
  active: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`rounded-md border px-2 py-1 text-xs transition ${
        active ? "border-emerald-400 bg-emerald-500/20 text-emerald-100" : "border-slate-600 hover:border-slate-400"
      }`}
    >
      {label}
    </button>
  );
}

function TabButton({
  label,
  active,
  onClick,
}: {
  label: string;
  active: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`rounded-md border px-3 py-1 text-xs transition ${
        active ? "border-violet-400 bg-violet-500/20 text-violet-100" : "border-slate-600 hover:border-slate-400"
      }`}
    >
      {label}
    </button>
  );
}

function ActionButton({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="rounded-md border border-slate-600 bg-slate-900 px-3 py-1 text-xs hover:border-cyan-400 hover:text-cyan-100"
    >
      {label}
    </button>
  );
}

function StatCard({ title, value, tone }: { title: string; value: string; tone: "cyan" | "emerald" | "amber" }) {
  const toneClass =
    tone === "cyan"
      ? "border-cyan-500/40 bg-cyan-500/10 text-cyan-100"
      : tone === "emerald"
        ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-100"
        : "border-amber-500/40 bg-amber-500/10 text-amber-100";
  return (
    <div className={`rounded-md border p-3 ${toneClass}`}>
      <p className="text-xs uppercase tracking-wide opacity-80">{title}</p>
      <p className="mt-1 text-lg font-semibold">{value}</p>
    </div>
  );
}

function averageConfidence(trades: TopTrade[]): number {
  if (trades.length === 0) return 0;
  const total = trades.reduce((sum, trade) => sum + trade.confidence, 0);
  return total / trades.length;
}

function buildConfidenceSeries(symbol: string, confidence: number): number[] {
  const seed = hashSymbol(symbol);
  const points = 14;
  const series: number[] = [];
  for (let i = 0; i < points; i += 1) {
    const wave = Math.sin((i + seed) * 0.7) * 2.2;
    const micro = Math.cos((i + seed) * 0.31) * 1.1;
    const drift = ((i - points / 2) / points) * ((seed % 5) - 2);
    const value = clamp(confidence + wave + micro + drift, 50, 99);
    series.push(Number(value.toFixed(2)));
  }
  series[series.length - 1] = Number(confidence.toFixed(2));
  return series;
}

function toSparklinePoints(series: number[], width: number, height: number, padding: number): string {
  const min = Math.min(...series);
  const max = Math.max(...series);
  const range = max - min || 1;
  return series
    .map((value, index) => {
      const x = padding + (index / (series.length - 1)) * (width - padding * 2);
      const y = height - padding - ((value - min) / range) * (height - padding * 2);
      return `${x.toFixed(2)},${y.toFixed(2)}`;
    })
    .join(" ");
}

function hashSymbol(symbol: string): number {
  return symbol.split("").reduce((acc, char) => acc + char.charCodeAt(0), 0);
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function buildWsUrl(marketTimeOverride: MarketTimeOverride): string {
  const raw = process.env.NEXT_PUBLIC_API_BASE_URL ?? "http://localhost:8000";
  const wsBase = raw.startsWith("https://") ? raw.replace("https://", "wss://") : raw.replace("http://", "ws://");
  const url = new URL(`${wsBase}/ws/top-trades`);
  if (marketTimeOverride !== "auto") {
    url.searchParams.set("market_time_override", marketTimeOverride);
  }
  return url.toString();
}

function buildBeginnerPlans(
  trades: TopTrade[],
  style: RecommendationStyle,
  accountSize: number,
  riskPerTradePct: number,
  maxDailyRiskPct: number,
): BeginnerPlan[] {
  const isAggressive = style === "aggressive";
  const riskBudgetPerTrade = Math.max(0, accountSize * (riskPerTradePct / 100));
  const maxDailyRisk = Math.max(0, accountSize * (maxDailyRiskPct / 100));
  return trades
    .filter((trade) => trade.eligible)
    .filter((trade) => trade.confidence >= (isAggressive ? 70 : 78))
    .filter((trade) => (isAggressive ? true : trade.risk_level !== "high"))
    .sort((a, b) => {
      if (isAggressive) {
        if (a.risk_level !== b.risk_level) {
          return a.risk_level === "high" ? -1 : 1;
        }
        return b.confidence - a.confidence;
      }
      if (a.risk_level !== b.risk_level) {
        return a.risk_level === "low" ? -1 : 1;
      }
      return b.confidence - a.confidence;
    })
    .slice(0, isAggressive ? 5 : 3)
    .map((trade) => {
      const baseTargetPct = isAggressive ? (trade.risk_level === "high" ? 3.2 : 2.4) : trade.risk_level === "low" ? 1.1 : 1.7;
      const confidenceBonus = clamp((trade.confidence - (isAggressive ? 70 : 78)) * 0.06, 0, isAggressive ? 1.8 : 0.9);
      const targetPct = Number((baseTargetPct + confidenceBonus).toFixed(2));
      const stopPct = Number((targetPct * (isAggressive ? 0.75 : 0.6)).toFixed(2));

      const targetPrice =
        trade.side === "long"
          ? trade.entry * (1 + targetPct / 100)
          : trade.entry * (1 - targetPct / 100);
      const stopPrice =
        trade.side === "long"
          ? trade.entry * (1 - stopPct / 100)
          : trade.entry * (1 + stopPct / 100);

      const action = trade.side === "long" ? "Buy" : "Short";
      const leadDriver = trade.top_positive_drivers[0] ?? "Model alignment remains supportive.";
      const riskPerShare = Math.max(0.01, Math.abs(trade.entry - stopPrice));
      const suggestedShares = Math.max(1, Math.floor(riskBudgetPerTrade / riskPerShare));
      const suggestedPositionValue = suggestedShares * trade.entry;
      const maxConcurrentPositions = Math.max(1, Math.floor(maxDailyRisk / Math.max(riskBudgetPerTrade, 1)));

      return {
        symbol: trade.symbol,
        companyName: trade.company_name,
        side: trade.side,
        confidence: trade.confidence,
        riskLevel: trade.risk_level,
        horizonMin: trade.horizon_min,
        entry: trade.entry,
        targetPrice: Number(targetPrice.toFixed(2)),
        stopPrice: Number(stopPrice.toFixed(2)),
        targetPct,
        stopPct,
        riskPerShare: Number(riskPerShare.toFixed(2)),
        suggestedShares,
        suggestedPositionValue: Number(suggestedPositionValue.toFixed(2)),
        riskBudgetPerTrade: Number(riskBudgetPerTrade.toFixed(2)),
        maxConcurrentPositions,
        action,
        reason: isAggressive
          ? `${leadDriver} High-momentum profile; expect wider swings and stricter risk management.`
          : `${leadDriver} Plan favors a smaller, higher-probability move.`,
      };
    });
}

function computeFearGreed(trades: TopTrade[]): FearGreed {
  if (trades.length === 0) {
    return { score: 50, label: "Neutral" };
  }

  const avgConfidence = averageConfidence(trades);
  const longCount = trades.filter((t) => t.side === "long").length;
  const highRiskCount = trades.filter((t) => t.risk_level === "high").length;
  const longRatio = longCount / trades.length;
  const highRiskRatio = highRiskCount / trades.length;
  const confidenceSignal = ((avgConfidence - 50) / 50) * 34;
  const directionalSignal = (longRatio - 0.5) * 20;
  const stabilitySignal = (0.5 - highRiskRatio) * 16;
  const score = Math.round(clamp(50 + confidenceSignal + directionalSignal + stabilitySignal, 0, 100));

  if (score <= 25) return { score, label: "Extreme Fear" };
  if (score <= 45) return { score, label: "Fear" };
  if (score <= 55) return { score, label: "Neutral" };
  if (score <= 75) return { score, label: "Greed" };
  return { score, label: "Extreme Greed" };
}

function evolveTrades(trades: TopTrade[]): TopTrade[] {
  return trades.map((trade, index) => {
    const wobble = Math.sin((Date.now() / 1000 + index) * 0.9) * 0.8;
    const drift = (index % 2 === 0 ? 0.2 : -0.2) * 0.25;
    const nextConfidence = clamp(trade.confidence + wobble + drift, 55, 95);
    return {
      ...trade,
      confidence: Number(nextConfidence.toFixed(2)),
      summary: `${trade.symbol} ${trade.side} setup updating in live demo mode.`,
    };
  });
}

const DEMO_CONFIG: ScoringConfig = {
  weights: {
    price_momentum: 0.18,
    relative_volume: 0.16,
    volatility_quality: 0.1,
    technical_alignment: 0.16,
    news_sentiment: 0.1,
    social_sentiment: 0.08,
    community_agreement: 0.1,
    historical_success: 0.12,
  },
  threshold: 75,
  display_max: 10,
  rules: {
    min_dollar_volume: 2000000,
    max_spread_bps: 35,
    sentiment_divergence_penalty_threshold: 40,
    sentiment_divergence_penalty: 8,
    low_community_threshold: 20,
    weak_technical_threshold: 45,
    low_community_technical_penalty: 6,
    high_event_risk_confidence_cap: 72,
  },
};

const DEMO_TRADES: TopTrade[] = [
  {
    symbol: "NVDA",
    company_name: "NVIDIA Corporation",
    side: "long",
    horizon_min: 60,
    confidence: 84.2,
    risk_level: "low",
    eligible: true,
    blocked_reason: null,
    entry: 952.8,
    stop_loss: 944,
    take_profit: 969,
    contributions: [],
    top_positive_drivers: ["price_momentum (+12.24)", "technical_alignment (+10.24)", "historical_success (+6.48)"],
    confidence_reducers: ["social_sentiment (-1.92)"],
    summary: "NVDA long setup with strong momentum and aligned technicals.",
    dollar_volume: 95000000,
    spread_bps: 12,
    event_risk_high: false,
    execution_quality_score: 84,
    execution_warnings: [],
    guardrail_note: null,
  },
  {
    symbol: "TSLA",
    company_name: "Tesla, Inc.",
    side: "short",
    horizon_min: 15,
    confidence: 79.6,
    risk_level: "medium",
    eligible: true,
    blocked_reason: null,
    entry: 178.4,
    stop_loss: 181,
    take_profit: 173.2,
    contributions: [],
    top_positive_drivers: ["relative_volume (+13.44)", "technical_alignment (+11.52)", "price_momentum (+10.08)"],
    confidence_reducers: ["news_sentiment (-4.0)"],
    summary: "TSLA short setup driven by heavy volume and support break.",
    dollar_volume: 120000000,
    spread_bps: 9,
    event_risk_high: false,
    execution_quality_score: 89,
    execution_warnings: [],
    guardrail_note: null,
  },
];
