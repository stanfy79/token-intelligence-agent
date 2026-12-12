import { Fragment, useEffect, useMemo, useState } from "react";
import { api, pollAnalysis } from "./services/api";
import type { AnalysisReport, Health, WatchlistItem } from "./types/api";
import {
  usePrefersReducedMotion,
  useTheme,
  type Theme,
} from "./hooks/useTheme";
import {
  fmtPct,
  fmtPrice,
  fmtUsd,
  shortAddress,
  timeAgo,
} from "./utils/format";
import AnimatedBackground from "./components/AnimatedBackground";
import SearchBar from "./components/SearchBar";
import ReportView from "./components/ReportView";
import TokenAvatar from "./components/TokenAvatar";
import { Badge } from "./components/ui/badge";
import { Button } from "./components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "./components/ui/card";
import { Skeleton } from "./components/ui/skeleton";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "./components/ui/table";

const EXAMPLES = [
  { label: "BONK", address: "DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263" },
  { label: "WIF", address: "EKpQGSJtjMFqKZ9KQanSqYXRcF8fBopzLHYxdM65zcjm" },
  { label: "JUP", address: "JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN" },
  {
    label: "Wrapped SOL",
    address: "So11111111111111111111111111111111111111112",
  },
];
const FEATURED_ADDRESS = "DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263";

type View = "home" | "report" | "watchlist";

const STEPS = [
  "Validating address",
  "Fetching CoinGecko data",
  "Fetching holder and security data",
  "Reading mint on Solana",
  "Running risk engine",
  "Writing AI memo",
];

function riskBadgeVariant(
  band: string | null | undefined,
): "default" | "warning" | "destructive" | "secondary" {
  if (band === "Safe") return "default";
  if (band === "Caution") return "warning";
  if (band === "Danger") return "destructive";
  return "secondary";
}

function ThemeToggle({
  theme,
  onToggle,
}: {
  theme: Theme;
  onToggle: () => void;
}) {
  const label =
    theme === "light" ? "Switch to dark theme" : "Switch to light theme";

  return (
    <Button
      type="button"
      variant="outline"
      size="icon"
      onClick={onToggle}
      aria-label={label}
      title={label}
      className="relative h-8 w-8 overflow-hidden rounded-lg"
    >
      {/* Sun icon (light theme) */}
      <svg
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
        className={`reduce-motion-instant absolute h-4 w-4 transition-all duration-300 ${
          theme === "light"
            ? "rotate-0 scale-100 opacity-100"
            : "-rotate-90 scale-75 opacity-0"
        }`}
      >
        <circle cx="12" cy="12" r="4" />
        <path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41" />
      </svg>

      {/* Moon icon (dark theme) */}
      <svg
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
        className={`reduce-motion-instant absolute h-4 w-4 transition-all duration-300 ${
          theme === "dark"
            ? "rotate-0 scale-100 opacity-100"
            : "rotate-90 scale-75 opacity-0"
        }`}
      >
        <path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z" />
      </svg>
    </Button>
  );
}

function InvestigationSteps({ step }: { step: number }) {
  return (
    <Card className="mx-auto max-w-xl animate-card-enter">
      <CardHeader className="border-b border-line pb-3">
        <div className="flex items-center justify-between gap-2">
          <CardTitle>Investigating token</CardTitle>
          <span className="text-xs text-muted tabular-nums">
            Step {Math.min(step + 1, STEPS.length)} / {STEPS.length}
          </span>
        </div>
      </CardHeader>
      <CardContent className="space-y-2.5 pt-4">
        {STEPS.map((label, i) => {
          const done = i < step;
          const active = i === step;
          return (
            <div key={label} className="flex items-center gap-3 text-sm">
              <span
                key={`${label}-${done ? "done" : active ? "active" : "idle"}`}
                className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full border text-[11px] font-semibold transition-colors duration-200 ${
                  done
                    ? "animate-step-pop border-up/40 bg-up/15 text-up"
                    : active
                      ? "border-warn/40 bg-warn/15 text-warn"
                      : "border-line bg-panel-2 text-muted"
                }`}
                aria-hidden="true"
              >
                {done ? "✓" : active ? "•" : i + 1}
              </span>
              <span
                className={
                  done
                    ? "text-up"
                    : active
                      ? "font-medium text-ink"
                      : "text-muted"
                }
              >
                {label}
              </span>
              {active && (
                <span className="ml-auto text-xs text-warn">Running…</span>
              )}
              {done && <span className="ml-auto text-xs text-up">Done</span>}
            </div>
          );
        })}
      </CardContent>
    </Card>
  );
}

export default function App() {
  const { theme, toggleTheme } = useTheme();
  const reducedMotion = usePrefersReducedMotion();

  const [view, setView] = useState<View>("home");
  const [address, setAddress] = useState("");
  const [loading, setLoading] = useState(false);
  const [step, setStep] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [report, setReport] = useState<AnalysisReport | null>(null);
  const [history, setHistory] = useState<AnalysisReport[]>([]);
  const [historyLoading, setHistoryLoading] = useState(true);
  const [watchlist, setWatchlist] = useState<WatchlistItem[]>([]);
  const [removingIds, setRemovingIds] = useState<Set<string>>(() => new Set());
  const [toastMessage, setToastMessage] = useState<{
    id: number;
    text: string;
  } | null>(null);
  const [health, setHealth] = useState<Health | null>(null);
  const [healthError, setHealthError] = useState(false);
  const [copiedWatchlistId, setCopiedWatchlistId] = useState<string | null>(
    null,
  );
  const [expandedHistory, setExpandedHistory] = useState<Set<string>>(
    () => new Set(),
  );

  useEffect(() => {
    api
      .health()
      .then(setHealth)
      .catch(() => setHealthError(true));
    api
      .history()
      .then(setHistory)
      .catch(() => undefined)
      .finally(() => setHistoryLoading(false));
    api
      .watchlist()
      .then(setWatchlist)
      .catch(() => undefined);

    const params = new URLSearchParams(window.location.search);
    const analysisId = params.get("analysis");
    if (analysisId) {
      api
        .getAnalysis(analysisId)
        .then((r) => {
          if (r.status === "done") {
            setReport(r);
            setAddress(r.address);
            setView("report");
          } else if (r.status === "failed") {
            setError(r.error ?? "Analysis failed.");
            setView("report");
          }
        })
        .catch(() => undefined);
    }
  }, []);

  function showToast(text: string) {
    const id = Date.now();
    setToastMessage({ id, text });
    window.setTimeout(() => {
      setToastMessage((current) => (current?.id === id ? null : current));
    }, 2000);
  }

  async function analyze(addr: string) {
    const trimmed = addr.trim();
    if (!trimmed) {
      setError("Paste a Solana token address first.");
      return;
    }
    setAddress(trimmed);
    setLoading(true);
    setError(null);
    setReport(null);
    setStep(0);
    const timer = window.setInterval(
      () => setStep((s) => Math.min(s + 1, STEPS.length - 1)),
      1800,
    );
    try {
      const job = await api.startAnalysis(trimmed);
      const done = await pollAnalysis(job.id, (r) => setReport(r));
      window.clearInterval(timer);
      if (done.status === "failed") {
        setError(done.error ?? "Analysis failed. Please try again.");
      } else {
        setStep(STEPS.length);
        setReport(done);
        setView("report");
        api
          .history()
          .then(setHistory)
          .catch(() => undefined);
      }
    } catch (e) {
      window.clearInterval(timer);
      setError(
        e instanceof Error
          ? e.message
          : "Analysis failed. Is the backend running on port 3001?",
      );
    } finally {
      setLoading(false);
    }
  }

  async function addToWatchlist() {
    if (!report) return;
    try {
      const item = await api.addToWatchlist(report.address);
      setWatchlist((w) => [
        item,
        ...w.filter((x) => x.address !== item.address),
      ]);
      showToast(
        `Added ${item.symbol ?? shortAddress(item.address)} to watchlist`,
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not add to watchlist.");
    }
  }

  async function removeFromWatchlist(id: string) {
    if (reducedMotion) {
      await api.removeFromWatchlist(id).catch(() => undefined);
      setWatchlist((w) => w.filter((x) => x.id !== id));
      return;
    }
    setRemovingIds((prev) => new Set(prev).add(id));
    window.setTimeout(() => {
      api.removeFromWatchlist(id).catch(() => undefined);
      setWatchlist((w) => w.filter((x) => x.id !== id));
      setRemovingIds((prev) => {
        const next = new Set(prev);
        next.delete(id);
        return next;
      });
    }, 200);
  }

  async function copyWatchlistAddress(item: WatchlistItem) {
    try {
      await navigator.clipboard.writeText(item.address);
      setCopiedWatchlistId(item.id);
      window.setTimeout(() => setCopiedWatchlistId(null), 1600);
    } catch {
      setCopiedWatchlistId(null);
    }
  }

  const onWatchlist = report
    ? watchlist.some((w) => w.address === report.address)
    : false;
  const totalWatchlistLiquidity = watchlist.reduce(
    (s, w) => s + (w.liquidityUsd ?? 0),
    0,
  );
  const historyGroups = useMemo(() => {
    const groups = new Map<string, AnalysisReport[]>();
    for (const item of history) {
      const runs = groups.get(item.address) ?? [];
      runs.push(item);
      groups.set(item.address, runs);
    }
    return [...groups.entries()]
      .map(([address, runs]) => ({
        address,
        runs,
        latest: runs[0],
      }))
      .slice(0, 8);
  }, [history]);
  const featuredReport = history.find(
    (item) => item.address === FEATURED_ADDRESS && item.status === "done",
  );

  const iconForAddress = (addr: string): string | null =>
    history.find((h) => h.address === addr)?.token?.imageUrl ??
    watchlist.find((w) => w.address === addr)?.imageUrl ??
    null;

  return (
    <div className="relative min-h-screen bg-surface text-ink theme-transition">
      <AnimatedBackground />

      <div className="relative z-10 flex min-h-screen flex-col">
        <header className="glass-header theme-transition sticky top-0 z-30 border-b border-line">
          <div className="mx-auto flex max-w-[1200px] flex-wrap items-center gap-3 px-4 py-3 sm:px-6">
            <button
              type="button"
              className="flex items-center gap-2.5 text-left cursor-pointer"
              onClick={() => {
                setError(null);
                setView("home");
              }}
            >
              <span className="grid h-8 w-8 place-items-center rounded-xl border border-up/35 bg-up/12 text-sm font-bold text-up">
                <img
                  src="/logo.png"
                  alt="Token Intelligence Agent Logo"
                  className="rounded-lg"
                />
              </span>
              <div>
                <div className="text-sm font-bold leading-none tracking-tight text-ink">
                  AI Token Intelligence
                </div>
                <div className="mt-0.5 text-[11px] leading-none text-muted">
                  Solana Risk &amp; Market Terminal
                </div>
              </div>
            </button>

            <nav
              className="flex items-center gap-1 sm:ml-4"
              aria-label="Primary navigation"
            >
              <Button
                variant={
                  view === "home" || view === "report" ? "secondary" : "ghost"
                }
                size="sm"
                onClick={() => setView("home")}
              >
                Analyze
              </Button>
              <Button
                variant={view === "watchlist" ? "secondary" : "ghost"}
                size="sm"
                onClick={() => setView("watchlist")}
              >
                Watchlist ({watchlist.length})
              </Button>
            </nav>

            <div className="flex-1" />

            <div className="flex flex-wrap items-center gap-1.5">
              {healthError ? (
                <Badge variant="destructive">Backend offline (port 3001)</Badge>
              ) : health ? (
                <>
                  <Badge
                    variant={
                      health.coingeckoKeyConfigured ? "default" : "warning"
                    }
                  >
                    {health.coingeckoKeyConfigured
                      ? "CoinGecko Analyst"
                      : "Public GeckoTerminal"}
                  </Badge>
                  <Badge variant={health.llmConfigured ? "info" : "secondary"}>
                    {health.llmConfigured ? "LLM Memo" : "Rule-based Memo"}
                  </Badge>
                </>
              ) : null}
              <ThemeToggle theme={theme} onToggle={toggleTheme} />
            </div>
          </div>
        </header>

        <main className="mx-auto w-full max-w-[1200px] flex-1 px-4 pb-16 pt-6 sm:px-6">
          {view === "home" && (
            <div key="view-home" className="animate-view-enter space-y-8">
              <section className="mx-auto max-w-3xl pt-4 text-center sm:pt-8">
                <h1 className="text-2xl font-bold tracking-tight text-ink sm:text-4xl">
                  Solana token risk &amp; market intelligence
                </h1>
                <p className="mt-2 text-sm text-muted sm:text-base">
                  Paste a Solana token address and get a full risk report in
                  seconds, with live CoinGecko data, onchain authority checks,
                  and a plain English AI memo.
                </p>

                <div className="mt-6 text-left">
                  <SearchBar
                    value={address}
                    onChange={setAddress}
                    onAnalyze={analyze}
                    loading={loading}
                    theme={theme}
                    autoFocus
                  />
                </div>

                <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
                  <span className="text-xs font-medium text-muted">
                    Example tokens:
                  </span>
                  {EXAMPLES.map((ex) => {
                    const cachedIcon = iconForAddress(ex.address);
                    return (
                      <Button
                        key={ex.address}
                        variant="outline"
                        size="sm"
                        disabled={loading}
                        onClick={() => {
                          setAddress(ex.address);
                          analyze(ex.address);
                        }}
                      >
                        {cachedIcon && (
                          <TokenAvatar
                            src={cachedIcon}
                            symbol={ex.label}
                            name={ex.label}
                            size="xs"
                            className="rounded-full"
                          />
                        )}
                        {ex.label}
                      </Button>
                    );
                  })}
                </div>
              </section>

              <section aria-label="Featured BONK example">
                <Card>
                  <CardContent className="flex flex-col gap-4 py-4 sm:flex-row sm:items-center sm:justify-between">
                    <div className="flex min-w-0 items-center gap-3">
                      <TokenAvatar
                        src={featuredReport?.token?.imageUrl}
                        symbol={featuredReport?.token?.symbol ?? "BONK"}
                        name={featuredReport?.token?.name ?? "Bonk"}
                        size="md"
                      />
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <h2 className="text-sm font-semibold text-ink">
                            Featured example: BONK
                          </h2>
                          {featuredReport && (
                            <Badge variant="secondary">Saved report</Badge>
                          )}
                        </div>
                        {historyLoading ? (
                          <p className="mt-1 text-xs text-muted">Loading saved BONK report…</p>
                        ) : featuredReport ? (
                          <div className="mt-2 flex flex-wrap gap-x-5 gap-y-1 text-xs text-muted tabular-nums">
                            <span>
                              Score:{" "}
                              {featuredReport.risk ? (
                                <Badge
                                  variant={riskBadgeVariant(
                                    featuredReport.risk.band,
                                  )}
                                >
                                  {featuredReport.risk.score}/100 ·{" "}
                                  {featuredReport.risk.band}
                                </Badge>
                              ) : (
                                "Unavailable"
                              )}
                            </span>
                            <span>
                              Price:{" "}
                              {featuredReport.token?.priceUsd != null
                                ? fmtPrice(featuredReport.token.priceUsd)
                                : "Unavailable"}
                            </span>
                            <span>
                              Liquidity:{" "}
                              {featuredReport.token?.liquidityUsd != null
                                ? fmtUsd(featuredReport.token.liquidityUsd)
                                : "Unavailable"}
                            </span>
                          </div>
                        ) : (
                          <p className="mt-1 text-xs text-muted">
                            Run a live analysis to see BONK’s current score,
                            price, and liquidity.
                          </p>
                        )}
                      </div>
                    </div>
                    <Button
                      type="button"
                      disabled={loading || historyLoading}
                      onClick={() => {
                        if (featuredReport) {
                          setError(null);
                          setReport(featuredReport);
                          setAddress(featuredReport.address);
                          setView("report");
                        } else {
                          setAddress(FEATURED_ADDRESS);
                          analyze(FEATURED_ADDRESS);
                        }
                      }}
                    >
                      {historyLoading
                        ? "Loading…"
                        : featuredReport
                        ? "Open full report"
                        : "Run BONK analysis"}
                    </Button>
                  </CardContent>
                </Card>
              </section>

              {loading && <InvestigationSteps step={step} />}

              {error && (
                <div
                  role="alert"
                  className="glass-card mx-auto max-w-3xl border-down/40 bg-down/10 p-4 text-sm text-down"
                >
                  <div className="font-semibold">
                    Could not analyze this token.
                  </div>
                  <p className="mt-1 leading-relaxed text-ink">{error}</p>
                </div>
              )}

              <section
                aria-label="Capabilities"
                className="grid gap-4 md:grid-cols-3"
              >
                {[
                  {
                    title: "Price and Liquidity",
                    desc: "Live price, 24h volume, top pool depth, and real CoinGecko hourly OHLCV candlesticks.",
                  },
                  {
                    title: "Whale and Holder Analysis",
                    desc: "Top holder share, largest single wallet concentration, and sortable distribution table.",
                  },
                  {
                    title: "Risk Score with Sources",
                    desc: "Deterministic 0–100 score where every rule shows its measured value and upstream source.",
                  },
                ].map((feature, idx) => (
                  <Card
                    key={feature.title}
                    interactive
                    className="animate-card-enter"
                    style={
                      reducedMotion
                        ? undefined
                        : { animationDelay: `${(idx + 1) * 40}ms` }
                    }
                  >
                    <CardHeader>
                      <CardTitle>{feature.title}</CardTitle>
                      <CardDescription>{feature.desc}</CardDescription>
                    </CardHeader>
                  </Card>
                ))}
              </section>

              <section aria-label="Recent analyses">
                <div className="mb-3 flex items-center justify-between">
                  <h2 className="text-base font-semibold tracking-tight text-ink">
                    Recent Analyses
                  </h2>
                  <span className="text-xs text-muted tabular-nums">
                    {historyLoading
                      ? "Loading analyses…"
                      : `${historyGroups.length} tokens · ${history.length} saved`}
                  </span>
                </div>

                {historyLoading ? (
                  <Card>
                    <CardContent className="space-y-3 py-6" role="status" aria-label="Loading recent analyses">
                      <Skeleton className="h-4 w-40" />
                      <Skeleton className="h-10 w-full" />
                    </CardContent>
                  </Card>
                ) : history.length === 0 ? (
                  <Card>
                    <CardContent className="py-10 text-center text-sm text-muted">
                      No analyses yet, try the featured BONK example below.
                    </CardContent>
                  </Card>
                ) : (
                  <Card className="border-none">
                    <Table>
                      <TableHeader>
                        <TableRow>
                          <TableHead>Token</TableHead>
                          <TableHead>Risk</TableHead>
                          <TableHead className="text-right">Price</TableHead>
                          <TableHead className="text-right">
                            24h change
                          </TableHead>
                          <TableHead className="text-right">Analyzed</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {historyGroups.map(({ address, runs, latest }) => {
                          const change =
                            latest.token?.priceChange24hPct ?? null;
                          const expanded = expandedHistory.has(address);
                          return (
                            <Fragment key={address}>
                              <TableRow
                                key={address}
                                className="cursor-pointer"
                                onClick={() => {
                                  setError(null);
                                  setReport(latest);
                                  setAddress(latest.address);
                                  setView("report");
                                }}
                              >
                                <TableCell>
                                  <div className="flex items-center gap-2.5">
                                    <TokenAvatar
                                      src={latest.token?.imageUrl}
                                      symbol={latest.token?.symbol}
                                      name={latest.token?.name}
                                      size="sm"
                                    />
                                    <div className="min-w-0">
                                      <div className="flex items-center gap-1.5">
                                        <span className="font-semibold text-ink">
                                          {latest.token?.symbol ?? "—"}
                                        </span>
                                        <span className="truncate text-xs text-muted">
                                          {latest.token?.name ??
                                            shortAddress(address)}
                                        </span>
                                        <Badge variant="secondary">
                                          {runs.length}{" "}
                                          {runs.length === 1 ? "run" : "runs"}
                                        </Badge>
                                      </div>
                                      <div className="font-mono text-[11px] text-muted">
                                        {shortAddress(address)}
                                      </div>
                                    </div>
                                  </div>
                                </TableCell>
                                <TableCell>
                                  {latest.risk ? (
                                    <Badge
                                      variant={riskBadgeVariant(
                                        latest.risk.band,
                                      )}
                                    >
                                      {latest.risk.band} · {latest.risk.score}
                                      /100
                                    </Badge>
                                  ) : (
                                    <span className="text-xs text-muted">
                                      —
                                    </span>
                                  )}
                                </TableCell>
                                <TableCell className="text-right font-medium text-ink">
                                  {fmtPrice(latest.token?.priceUsd)}
                                </TableCell>
                                <TableCell
                                  className={`text-right font-medium ${change == null ? "text-muted" : change >= 0 ? "text-up" : "text-down"}`}
                                >
                                  {change == null
                                    ? "24h change unavailable"
                                    : fmtPct(change)}
                                </TableCell>
                                <TableCell className="text-right text-xs text-muted">
                                  <div className="flex items-center justify-end gap-2">
                                    <span>{timeAgo(latest.createdAt)}</span>
                                    {runs.length > 1 && (
                                      <button
                                        type="button"
                                        className="rounded-md border border-line px-2 py-1 text-ink cursor-pointer"
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          setExpandedHistory((current) => {
                                            const next = new Set(current);
                                            if (next.has(address))
                                              next.delete(address);
                                            else next.add(address);
                                            return next;
                                          });
                                        }}
                                      >
                                        {expanded ? "Collapse" : "Expand"}
                                      </button>
                                    )}
                                  </div>
                                </TableCell>
                              </TableRow>
                              {expanded &&
                                runs.slice(1).map((run, index) => {
                                  const runChange =
                                    run.token?.priceChange24hPct ?? null;
                                  const previousRun = runs[index + 2];
                                  const score = run.risk?.score ?? null;
                                  const previousScore =
                                    previousRun?.risk?.score ?? null;
                                  let scoreChange = "";
                                  if (score != null && previousScore != null) {
                                    const direction =
                                      score > previousScore
                                        ? "up"
                                        : score < previousScore
                                          ? "down"
                                          : "unchanged from";
                                    scoreChange =
                                      direction === "unchanged from"
                                        ? `${score}, unchanged from ${previousScore}`
                                        : `${score}, ${direction} from ${previousScore}`;
                                  }
                                  return (
                                    <TableRow
                                      key={run.id}
                                      className="cursor-pointer bg-panel-2/25"
                                      onClick={() => {
                                        setError(null);
                                        setReport(run);
                                        setAddress(run.address);
                                        setView("report");
                                      }}
                                    >
                                      <TableCell className="pl-12">
                                        <span className="font-medium text-ink">
                                          {run.token?.symbol ?? "—"}
                                        </span>
                                        <span className="ml-2 text-xs text-muted">
                                          Older run
                                        </span>
                                      </TableCell>
                                      <TableCell>
                                        {score != null ? (
                                          <Badge
                                            variant={riskBadgeVariant(
                                              run.risk?.band,
                                            )}
                                          >
                                            {scoreChange ||
                                              `${run.risk?.band ?? ""} · ${score}/100`}
                                          </Badge>
                                        ) : (
                                          <span className="text-xs text-muted">
                                            —
                                          </span>
                                        )}
                                      </TableCell>
                                      <TableCell className="text-right font-medium text-ink">
                                        {fmtPrice(run.token?.priceUsd)}
                                      </TableCell>
                                      <TableCell className="text-right text-xs text-muted">
                                        {runChange == null
                                          ? "24h change unavailable"
                                          : fmtPct(runChange)}
                                      </TableCell>
                                      <TableCell className="text-right text-xs text-muted">
                                        {timeAgo(run.createdAt)}
                                      </TableCell>
                                    </TableRow>
                                  );
                                })}
                            </Fragment>
                          );
                        })}
                      </TableBody>
                    </Table>
                  </Card>
                )}
              </section>
            </div>
          )}

          {view === "report" && (
            <div key="view-report" className="animate-view-enter space-y-4">
              <Card className="p-3">
                <SearchBar
                  value={address}
                  onChange={setAddress}
                  onAnalyze={analyze}
                  loading={loading}
                  theme={theme}
                  compact
                />
              </Card>

              {loading && (
                <div className="space-y-4">
                  <InvestigationSteps step={step} />
                  <Skeleton className="h-44 w-full" />
                  <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                    <Skeleton className="h-20 w-full" />
                    <Skeleton className="h-20 w-full" />
                    <Skeleton className="h-20 w-full" />
                    <Skeleton className="h-20 w-full" />
                  </div>
                  <Skeleton className="h-80 w-full" />
                </div>
              )}

              {error && (
                <div
                  role="alert"
                  className="glass-card border-down/40 bg-down/10 p-4 text-sm text-down"
                >
                  <div className="font-semibold">
                    Could not analyze this token.
                  </div>
                  <p className="mt-1 leading-relaxed text-ink">{error}</p>
                </div>
              )}

              {report && report.status === "done" && (
                <ReportView
                  report={report}
                  onAddToWatchlist={addToWatchlist}
                  watchlistAdded={onWatchlist}
                  onReanalyze={() => analyze(report.address)}
                  theme={theme}
                />
              )}

              {!report && !loading && !error && (
                <Card>
                  <CardContent className="py-12 text-center text-sm text-muted">
                    No report loaded. Paste a Solana token address above to run
                    an analysis.
                  </CardContent>
                </Card>
              )}
            </div>
          )}

          {view === "watchlist" && (
            <div key="view-watchlist" className="animate-view-enter space-y-6">
              <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
                <div>
                  <h1 className="text-2xl font-bold tracking-tight text-ink">
                    Watchlist
                  </h1>
                  <p className="mt-1 text-sm text-muted">
                    Saved Solana tokens with live risk badges. Re-run any token
                    for a fresh report.
                  </p>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <Card glass="tile" className="px-4 py-2.5">
                    <div className="text-[11px] font-medium text-muted">
                      Tokens watched
                    </div>
                    <div className="mt-0.5 text-xl font-bold text-ink tabular-nums">
                      {watchlist.length}
                    </div>
                  </Card>
                  <Card glass="tile" className="px-4 py-2.5">
                    <div className="text-[11px] font-medium text-muted">
                      Monitored liquidity
                    </div>
                    <div className="mt-0.5 text-xl font-bold text-ink tabular-nums">
                      {fmtUsd(totalWatchlistLiquidity)}
                    </div>
                  </Card>
                </div>
              </div>

              {watchlist.length === 0 ? (
                <Card>
                  <CardContent className="py-12 text-center text-sm text-muted">
                    Your watchlist is empty, analyze a token then click Add to
                    watchlist.
                  </CardContent>
                </Card>
              ) : (
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
                  {watchlist.map((w, idx) => {
                    const change = w.priceChange24hPct;
                    const removing = removingIds.has(w.id);
                    return (
                      <Card
                        key={w.id}
                        interactive
                        className={`animate-card-enter flex flex-col justify-between transition-all duration-200 ${
                          removing ? "translate-x-3 scale-[0.98] opacity-0" : ""
                        }`}
                        style={
                          reducedMotion
                            ? undefined
                            : { animationDelay: `${Math.min(idx, 8) * 40}ms` }
                        }
                      >
                        <CardHeader className="pb-3">
                          <div className="flex items-start justify-between gap-2">
                            <div className="flex min-w-0 items-start gap-2.5">
                              <TokenAvatar
                                src={w.imageUrl ?? iconForAddress(w.address)}
                                symbol={w.symbol}
                                name={w.name}
                                size="sm"
                                className="mt-0.5 h-9 w-9 rounded-xl"
                              />
                              <div className="min-w-0">
                                <div className="flex items-center gap-2">
                                  <span className="font-bold text-ink">
                                    {w.symbol ?? "—"}
                                  </span>
                                  <span className="truncate text-xs text-muted">
                                    {w.name ?? "Unknown"}
                                  </span>
                                </div>
                                <div className="mt-1 flex items-center gap-1.5 text-xs text-muted">
                                  <code className="font-mono text-[11px] text-muted">
                                    {shortAddress(w.address)}
                                  </code>
                                  <button
                                    type="button"
                                    onClick={() => copyWatchlistAddress(w)}
                                    aria-label={`Copy address ${w.address}`}
                                    className="rounded-md border border-line bg-panel-2 px-1.5 py-0.5 text-[10px] text-muted transition-colors duration-150 hover:text-ink cursor-pointer"
                                  >
                                    {copiedWatchlistId === w.id
                                      ? "Copied"
                                      : "Copy"}
                                  </button>
                                </div>
                              </div>
                            </div>

                            {w.riskBand != null && w.riskScore != null ? (
                              <Badge variant={riskBadgeVariant(w.riskBand)}>
                                {w.riskBand} · {w.riskScore}/100
                              </Badge>
                            ) : w.riskBand ? (
                              <Badge variant={riskBadgeVariant(w.riskBand)}>
                                {w.riskBand}
                              </Badge>
                            ) : null}
                          </div>
                        </CardHeader>

                        <CardContent className="space-y-3">
                          <div className="grid grid-cols-3 gap-2 rounded-xl border border-line/80 bg-panel-2/65 p-2.5 tabular-nums">
                            <div>
                              <div className="text-[11px] text-muted">
                                Price
                              </div>
                              <div className="mt-0.5 truncate text-sm font-semibold text-ink">
                                {fmtPrice(w.priceUsd)}
                              </div>
                            </div>
                            <div>
                              <div className="text-[11px] text-muted">24h</div>
                              <div
                                className={`mt-0.5 truncate text-sm font-semibold ${
                                  change == null
                                    ? "text-muted"
                                    : change >= 0
                                      ? "text-up"
                                      : "text-down"
                                }`}
                              >
                                {change == null
                                  ? "24h change unavailable"
                                  : fmtPct(change)}
                              </div>
                            </div>
                            <div>
                              <div className="text-[11px] text-muted">
                                Liquidity
                              </div>
                              <div className="mt-0.5 truncate text-sm font-semibold text-ink">
                                {w.liquidityUsd != null
                                  ? fmtUsd(w.liquidityUsd)
                                  : "Missing data"}
                              </div>
                            </div>
                          </div>

                          <div className="flex items-center justify-between gap-2 pt-1">
                            <span className="text-xs text-muted">
                              Added {timeAgo(w.addedAt)}
                            </span>
                            <div className="flex items-center gap-1.5">
                              <Button
                                size="sm"
                                variant="outline"
                                onClick={() => removeFromWatchlist(w.id)}
                                aria-label={`Remove ${w.symbol ?? w.address} from watchlist`}
                              >
                                Remove
                              </Button>
                              <Button
                                size="sm"
                                onClick={() => {
                                  setAddress(w.address);
                                  analyze(w.address);
                                }}
                              >
                                Re-analyze
                              </Button>
                            </div>
                          </div>
                        </CardContent>
                      </Card>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </main>

        <footer className="border-t border-line py-5 theme-transition">
          <div className="mx-auto max-w-[1200px] px-4 text-center text-xs text-muted sm:px-6">
            Data by CoinGecko API · Solana onchain data via CoinGecko and Solana
            RPC · Not financial advice.
          </div>
        </footer>
      </div>

      {toastMessage && (
        <div
          key={toastMessage.id}
          role="status"
          aria-live="polite"
          className="glass-hero animate-toast fixed right-4 bottom-4 z-50 flex items-center gap-2 border-up/35 px-4 py-2.5 text-xs font-semibold text-up sm:right-6 sm:bottom-6"
        >
          <span className="h-2 w-2 rounded-full bg-up" aria-hidden="true" />
          <span>{toastMessage.text}</span>
        </div>
      )}
    </div>
  );
}
