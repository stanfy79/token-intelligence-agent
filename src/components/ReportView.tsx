import { useMemo, useState } from "react";
import type { AnalysisReport, RiskRule } from "../types/api";
import { usePrefersReducedMotion, type Theme } from "../hooks/useTheme";
import { fmtNum, fmtPct, fmtPrice, fmtUsd, shortAddress } from "../utils/format";
import { Badge } from "./ui/badge";
import { Button } from "./ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "./ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "./ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "./ui/tabs";
import ScoreCard, { useCountUpValue } from "./ScoreCard";
import TokenAvatar from "./TokenAvatar";
import TokenChart, { type ChartMode, type ChartTimeframe } from "./TokenChart";

type DotTone = "safe" | "caution" | "danger" | "missing";

function dotToneFromRule(rule: RiskRule | undefined, fallbackAvailable: boolean): DotTone {
  if (!rule) return fallbackAvailable ? "safe" : "missing";
  if (rule.severity === "danger") return "danger";
  if (rule.severity === "warning") return "caution";
  return "safe";
}

function StatTile({
  label,
  value,
  tone,
  delayMs,
  reducedMotion,
}: {
  label: string;
  value: string;
  tone: DotTone;
  delayMs: number;
  reducedMotion: boolean;
}) {
  const dotClass =
    tone === "safe"
      ? "bg-up"
      : tone === "caution"
        ? "bg-warn"
        : tone === "danger"
          ? "bg-down"
          : "bg-muted/50";
  const statusText =
    tone === "safe"
      ? "Safe"
      : tone === "caution"
        ? "Caution"
        : tone === "danger"
          ? "Danger"
          : "Unavailable";

  return (
    <Card
      glass="tile"
      interactive
      className="animate-card-enter px-3.5 py-3"
      style={reducedMotion ? undefined : { animationDelay: `${delayMs}ms` }}
    >
      <div className="flex items-center justify-between gap-2">
        <span className="truncate text-[11px] font-medium text-muted">{label}</span>
        <span className="inline-flex shrink-0 items-center gap-1.5 text-[11px] text-muted">
          <span className={`h-2 w-2 rounded-full ${dotClass}`} aria-hidden="true" />
          <span>{statusText}</span>
        </span>
      </div>
      <div
        className={`mt-1.5 truncate text-base font-semibold tabular-nums ${
          value === "Missing data" ? "text-sm font-medium text-muted" : "text-ink"
        }`}
      >
        {value}
      </div>
    </Card>
  );
}

function CopyInlineButton({ text, label = "Copy" }: { text: string; label?: string }) {
  const [copied, setCopied] = useState(false);

  async function handleCopy() {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    } catch {
      setCopied(false);
    }
  }

  return (
    <button
      type="button"
      onClick={handleCopy}
      aria-label={`${label} ${text}`}
      className="rounded-md border border-line bg-panel-2 px-1.5 py-0.5 text-[11px] font-medium text-muted transition-colors duration-150 hover:border-line-2 hover:text-ink cursor-pointer"
    >
      {copied ? "Copied" : label}
    </button>
  );
}

type HolderSortKey = "rank" | "share" | "balance";

export default function ReportView({
  report,
  onAddToWatchlist,
  watchlistAdded,
  onReanalyze,
  theme,
}: {
  report: AnalysisReport;
  onAddToWatchlist: () => void;
  watchlistAdded: boolean;
  onReanalyze: () => void;
  theme: Theme;
}) {
  const reducedMotion = usePrefersReducedMotion();
  const t = report.token!;
  const risk = report.risk!;
  const [chartMode, setChartMode] = useState<ChartMode>("candles");
  const [timeframe, setTimeframe] = useState<ChartTimeframe>("24H");
  const [copiedLink, setCopiedLink] = useState(false);
  const [holderSort, setHolderSort] = useState<{ key: HolderSortKey; dir: "asc" | "desc" }>({
    key: "rank",
    dir: "asc",
  });

  const animPrice = useCountUpValue(t.priceUsd, 400);
  const animLiq = useCountUpValue(t.liquidityUsd, 400);
  const animVol = useCountUpValue(t.volume24hUsd, 400);

  const ruleMap = useMemo(() => {
    const map = new Map<string, RiskRule>();
    for (const r of risk.rules) map.set(r.id, r);
    return map;
  }, [risk.rules]);

  const holders = report.holders ?? [];
  const top10 = holders.slice(0, 10);
  const top10Total = top10.reduce((s, h) => s + h.sharePct, 0);
  const others = Math.max(0, 100 - top10Total);
  const holderTokenColors = [
    "var(--color-up)",
    "var(--color-info)",
    "var(--color-warn)",
    "var(--color-down)",
    "var(--color-muted)",
    "var(--color-line-2)",
  ];

  const sortedHolders = useMemo(() => {
    const indexed = holders.map((h, i) => ({ ...h, rank: i + 1 }));
    indexed.sort((a, b) => {
      const mul = holderSort.dir === "asc" ? 1 : -1;
      if (holderSort.key === "rank") return (a.rank - b.rank) * mul;
      if (holderSort.key === "share") return (a.sharePct - b.sharePct) * mul;
      return ((a.balanceUsd ?? -1) - (b.balanceUsd ?? -1)) * mul;
    });
    return indexed;
  }, [holders, holderSort]);

  function toggleHolderSort(key: HolderSortKey) {
    setHolderSort((prev) =>
      prev.key === key
        ? { key, dir: prev.dir === "asc" ? "desc" : "asc" }
        : { key, dir: key === "rank" ? "asc" : "desc" },
    );
  }

  const mintRule = ruleMap.get("mint-authority");
  const freezeRule = ruleMap.get("freeze-authority");
  const liqRule = ruleMap.get("liquidity-ratio");
  const top10Rule = ruleMap.get("top10-share");
  const topHolderRule = ruleMap.get("top-holder");
  const poolAgeRule = ruleMap.get("pool-age");
  const volLiqRule = ruleMap.get("volume-liquidity");
  const drawdownRule = ruleMap.get("drawdown");
  const gtRule = ruleMap.get("gt-score");

  const volLiqPct =
    t.volume24hUsd != null && t.liquidityUsd != null && t.liquidityUsd > 0
      ? (t.volume24hUsd / t.liquidityUsd) * 100
      : null;

  const top10Display =
    top10.length > 0
      ? `${top10Total.toFixed(1)}%`
      : top10Rule?.value ?? "Missing data";

  const largestHolderDisplay =
    holders.length > 0
      ? `${holders[0].sharePct.toFixed(1)}%`
      : topHolderRule?.value ?? "Missing data";

  const mintDisplay =
    mintRule?.value ??
    (report.mintCheck?.mintAuthorityLive === true
      ? "Live"
      : report.mintCheck?.mintAuthorityLive === false
        ? "Revoked"
        : "Missing data");

  const freezeDisplay =
    freezeRule?.value ??
    (report.mintCheck?.freezeAuthorityLive === true
      ? "Live"
      : report.mintCheck?.freezeAuthorityLive === false
        ? "Revoked"
        : "Missing data");

  const tiles: { label: string; value: string; tone: DotTone }[] = [
    {
      label: "Liquidity",
      value: t.liquidityUsd != null ? fmtUsd(animLiq) : "Missing data",
      tone:
        t.liquidityUsd == null
          ? "missing"
          : liqRule
            ? dotToneFromRule(liqRule, true)
            : t.liquidityUsd < 50_000
              ? "caution"
              : "safe",
    },
    {
      label: "Top 10 holder share",
      value: top10Display,
      tone: top10Display === "Missing data" ? "missing" : dotToneFromRule(top10Rule, true),
    },
    {
      label: "Largest holder",
      value: largestHolderDisplay,
      tone: largestHolderDisplay === "Missing data" ? "missing" : dotToneFromRule(topHolderRule, true),
    },
    {
      label: "Mint authority",
      value: mintDisplay,
      tone:
        mintDisplay === "Missing data"
          ? "missing"
          : mintDisplay === "Revoked"
            ? "safe"
            : "danger",
    },
    {
      label: "Freeze authority",
      value: freezeDisplay,
      tone:
        freezeDisplay === "Missing data"
          ? "missing"
          : freezeDisplay === "Revoked"
            ? "safe"
            : "caution",
    },
    {
      label: "Pool age",
      value: t.poolAgeDays != null ? `${t.poolAgeDays.toFixed(1)} days` : "Missing data",
      tone: t.poolAgeDays == null ? "missing" : dotToneFromRule(poolAgeRule, true),
    },
    {
      label: "Volume vs liquidity",
      value: volLiqPct != null ? `${volLiqPct.toFixed(1)}%` : "Missing data",
      tone: volLiqPct == null ? "missing" : dotToneFromRule(volLiqRule, true),
    },
    {
      label: "Drawdown 24h",
      value: report.drawdown24hPct != null ? `${report.drawdown24hPct.toFixed(1)}%` : "Missing data",
      tone: report.drawdown24hPct == null ? "missing" : dotToneFromRule(drawdownRule, true),
    },
  ];

  async function copyReportLink() {
    const url = `${window.location.origin}${window.location.pathname}?analysis=${encodeURIComponent(report.id)}`;
    try {
      await navigator.clipboard.writeText(url);
      setCopiedLink(true);
      window.setTimeout(() => setCopiedLink(false), 1800);
    } catch {
      setCopiedLink(false);
    }
  }

  const overviewRows: { field: string; value: React.ReactNode; source: string }[] = [
    {
      field: "Supply",
      value: report.mintCheck?.supply != null ? fmtNum(Number(report.mintCheck.supply)) : "Missing data",
      source: "Solana RPC",
    },
    {
      field: "Decimals",
      value: report.mintCheck?.decimals != null ? String(report.mintCheck.decimals) : "Missing data",
      source: "Solana RPC",
    },
    {
      field: "Creator",
      value: "Unavailable (not returned by API)",
      source: "Solana RPC / CoinGecko",
    },
    {
      field: "Market cap",
      value: t.marketCapUsd != null ? fmtUsd(t.marketCapUsd) : "Missing data",
      source: "CoinGecko",
    },
    {
      field: "FDV",
      value: t.fdvUsd != null ? fmtUsd(t.fdvUsd) : "Missing data",
      source: "CoinGecko",
    },
    {
      field: "Holder count",
      value: t.holderCount != null ? fmtNum(t.holderCount) : "Missing data",
      source: "CoinGecko",
    },
    {
      field: "Mint authority",
      value: mintDisplay,
      source: "CoinGecko + Solana RPC",
    },
    {
      field: "Freeze authority",
      value: freezeDisplay,
      source: "CoinGecko + Solana RPC",
    },
    {
      field: "Liquidity (top pool)",
      value: t.liquidityUsd != null ? fmtUsd(t.liquidityUsd) : "Missing data",
      source: "CoinGecko",
    },
    {
      field: "24h volume",
      value: t.volume24hUsd != null ? fmtUsd(t.volume24hUsd) : "Missing data",
      source: "CoinGecko",
    },
    {
      field: "24h buys / sells",
      value:
        t.buyCount24h != null || t.sellCount24h != null
          ? `${fmtNum(t.buyCount24h)} / ${fmtNum(t.sellCount24h)}`
          : "Missing data",
      source: "CoinGecko",
    },
    {
      field: "Pool address",
      value: t.topPoolAddress ? (
        <span className="inline-flex items-center gap-2">
          <code className="font-mono text-xs">{shortAddress(t.topPoolAddress)}</code>
          <CopyInlineButton text={t.topPoolAddress} />
        </span>
      ) : (
        "Missing data"
      ),
      source: "CoinGecko",
    },
    {
      field: "DEX",
      value: t.topPoolDex ?? "Missing data",
      source: "CoinGecko",
    },
    {
      field: "Pool age",
      value: t.poolAgeDays != null ? `${t.poolAgeDays.toFixed(1)} days` : "Missing data",
      source: "CoinGecko",
    },
    {
      field: "Top pool 24h drawdown",
      value: report.drawdown24hPct != null ? `${report.drawdown24hPct.toFixed(1)}%` : "Missing data",
      source: "CoinGecko OHLCV",
    },
    {
      field: "Data source",
      value: report.dataSource === "coingecko-analyst" ? "CoinGecko Analyst" : "Public GeckoTerminal",
      source: "Backend",
    },
  ];

  const securityChecks: {
    label: string;
    status: "Safe" | "Risk" | "Missing data";
    value: string;
    explanation: string;
  }[] = [
    {
      label: "Mint authority",
      status: mintDisplay === "Revoked" ? "Safe" : mintDisplay === "Live" ? "Risk" : "Missing data",
      value: mintDisplay,
      explanation:
        mintRule?.detail ??
        (mintDisplay === "Revoked"
          ? "Minting is permanently disabled; supply cannot be inflated."
          : mintDisplay === "Live"
            ? "New tokens can still be minted by the authority."
            : "Mint authority state could not be verified."),
    },
    {
      label: "Freeze authority",
      status: freezeDisplay === "Revoked" ? "Safe" : freezeDisplay === "Live" ? "Risk" : "Missing data",
      value: freezeDisplay,
      explanation:
        freezeRule?.detail ??
        (freezeDisplay === "Revoked"
          ? "Token accounts cannot be frozen by an authority."
          : freezeDisplay === "Live"
            ? "An authority can freeze token transfers."
            : "Freeze authority state could not be verified."),
    },
  ];

  if (gtRule) {
    securityChecks.push({
      label: "CoinGecko GT score",
      status: gtRule.pointsDeducted > 0 ? "Risk" : "Safe",
      value: gtRule.value,
      explanation: gtRule.detail,
    });
  }

  return (
    <div className="space-y-4">
      {/* 2 & 3: Score card + Risks box */}
      <ScoreCard report={report} />

      {/* 4: 8 Stat Tiles with 50ms stagger */}
      <section aria-label="Key token metrics" className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {tiles.map((tile, idx) => (
          <StatTile
            key={tile.label}
            label={tile.label}
            value={tile.value}
            tone={tile.tone}
            delayMs={100 + idx * 50}
            reducedMotion={reducedMotion}
          />
        ))}
      </section>

      {/* 5: Birdeye-style tabs */}
      <Tabs defaultValue="price">
        <TabsList aria-label="Token analysis sections">
          <TabsTrigger value="price">Price</TabsTrigger>
          <TabsTrigger value="info">Info</TabsTrigger>
          <TabsTrigger value="security">Security</TabsTrigger>
          <TabsTrigger value="holders">Holders</TabsTrigger>
          <TabsTrigger value="markets">Markets</TabsTrigger>
        </TabsList>

        <TabsContent value="price">
          <Card>
            <CardHeader className="flex flex-col gap-3 space-y-0 border-b border-line pb-4 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <CardTitle className="text-base">
                  {t.symbol ?? "Token"} / USD
                  <span className="ml-2 text-xs font-normal text-muted">
                    {t.topPoolDex ? `${t.topPoolDex} top pool` : "Top pool"}
                  </span>
                </CardTitle>
                <CardDescription>
                  Hourly OHLCV from CoinGecko · {timeframe} view
                </CardDescription>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <div className="inline-flex rounded-xl border border-line bg-panel-2/80 p-0.5" role="group" aria-label="Chart timeframe">
                  {(["24H", "7D", "30D"] as ChartTimeframe[]).map((tf) => (
                    <button
                      key={tf}
                      type="button"
                      onClick={() => setTimeframe(tf)}
                      className={`rounded-lg px-2.5 py-1 text-xs font-semibold transition-all duration-150 cursor-pointer ${
                        timeframe === tf
                          ? "bg-panel text-ink border border-line-2 shadow-xs"
                          : "text-muted hover:text-ink"
                      }`}
                    >
                      {tf}
                    </button>
                  ))}
                </div>
                <div className="inline-flex rounded-xl border border-line bg-panel-2/80 p-0.5" role="group" aria-label="Chart type">
                  <button
                    type="button"
                    onClick={() => setChartMode("candles")}
                    className={`rounded-lg px-2.5 py-1 text-xs font-semibold transition-all duration-150 cursor-pointer ${
                      chartMode === "candles"
                        ? "bg-panel text-ink border border-line-2 shadow-xs"
                        : "text-muted hover:text-ink"
                    }`}
                  >
                    Candles
                  </button>
                  <button
                    type="button"
                    onClick={() => setChartMode("area")}
                    className={`rounded-lg px-2.5 py-1 text-xs font-semibold transition-all duration-150 cursor-pointer ${
                      chartMode === "area"
                        ? "bg-panel text-ink border border-line-2 shadow-xs"
                        : "text-muted hover:text-ink"
                    }`}
                  >
                    Line
                  </button>
                </div>
              </div>
            </CardHeader>
            <CardContent className="pt-4">
              <TokenChart address={report.address} mode={chartMode} timeframe={timeframe} theme={theme} />
              <div className="mt-4 grid grid-cols-2 gap-3 border-t border-line pt-4 text-sm sm:grid-cols-5 tabular-nums">
                <div>
                  <div className="text-[11px] text-muted">Price</div>
                  <div className="mt-0.5 break-all text-sm font-semibold text-ink">{fmtPrice(animPrice)}</div>
                </div>
                <div>
                  <div className="text-[11px] text-muted">24h change</div>
                  <div
                    className={`mt-0.5 font-semibold ${
                      t.priceChange24hPct == null
                        ? "text-muted"
                        : t.priceChange24hPct >= 0
                          ? "text-up"
                          : "text-down"
                    }`}
                  >
                    {t.priceChange24hPct == null ? "24h change unavailable" : fmtPct(t.priceChange24hPct)}
                  </div>
                  {t.priceChange24hPct == null && (
                    <div className="mt-1 text-[10px] text-muted">CoinGecko did not return a 24h change for this token</div>
                  )}
                </div>
                <div>
                  <div className="text-[11px] text-muted">24h volume</div>
                  <div className="mt-0.5 font-semibold text-ink">
                    {t.volume24hUsd != null ? fmtUsd(animVol) : "Missing data"}
                  </div>
                </div>
                <div>
                  <div className="text-[11px] text-muted">24h buys / sells</div>
                  <div className="mt-0.5 font-semibold text-ink">
                    {fmtNum(t.buyCount24h)} / {fmtNum(t.sellCount24h)}
                  </div>
                </div>
                <div>
                  <div className="text-[11px] text-muted">24h drawdown</div>
                  <div className="mt-0.5 font-semibold text-ink">
                    {report.drawdown24hPct != null ? `${report.drawdown24hPct.toFixed(1)}%` : "Missing data"}
                  </div>
                </div>
              </div>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="info">
          <Card>
            <CardHeader className="border-b border-line pb-3">
              <CardTitle>Token Overview</CardTitle>
              <CardDescription>
                Every fetched metric alongside its upstream source. Missing fields are labeled explicitly.
              </CardDescription>
            </CardHeader>
            <CardContent className="pt-4">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Metric</TableHead>
                    <TableHead>Value</TableHead>
                    <TableHead>Source</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {overviewRows.map((row) => (
                    <TableRow key={row.field}>
                      <TableCell className="font-medium text-muted">{row.field}</TableCell>
                      <TableCell className="font-medium text-ink">{row.value}</TableCell>
                      <TableCell className="text-xs text-muted">{row.source}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="security">
          <div className="space-y-4">
            <Card>
              <CardHeader className="border-b border-line pb-3">
                <CardTitle>Onchain &amp; Token Security Checks</CardTitle>
                <CardDescription>
                  Authority checks from Solana RPC and CoinGecko token metadata.
                </CardDescription>
              </CardHeader>
              <CardContent className="divide-y divide-line/70 pt-2">
                {securityChecks.map((check) => (
                  <div
                    key={check.label}
                    className="flex flex-col gap-2 py-3 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-semibold text-ink">{check.label}</span>
                        <Badge
                          variant={
                            check.status === "Safe"
                              ? "default"
                              : check.status === "Risk"
                                ? "destructive"
                                : "secondary"
                          }
                        >
                          {check.status}
                        </Badge>
                      </div>
                      <p className="mt-1 text-xs text-muted">{check.explanation}</p>
                    </div>
                    <div className="shrink-0 text-sm font-semibold text-ink tabular-nums">
                      {check.value}
                    </div>
                  </div>
                ))}
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="border-b border-line pb-3">
                <CardTitle>Deterministic Risk Breakdown</CardTitle>
                <CardDescription>
                  Score {risk.score}/100 ({risk.band}) = 100 minus fired rule deductions, floored at 0. Category ratings are not added together.
                </CardDescription>
              </CardHeader>
              <CardContent className="pt-4">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Rule</TableHead>
                      <TableHead>Measured value</TableHead>
                      <TableHead>Status</TableHead>
                      <TableHead className="text-right">Deduction</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {risk.rules.map((rule) => (
                      <TableRow key={rule.id}>
                        <TableCell>
                          <div className="font-medium text-ink">{rule.label}</div>
                          <div className="mt-0.5 text-xs text-muted">{rule.detail}</div>
                        </TableCell>
                        <TableCell className="font-medium text-ink">{rule.value}</TableCell>
                        <TableCell>
                          <Badge
                            variant={
                              rule.severity === "danger"
                                ? "destructive"
                                : rule.severity === "warning"
                                  ? "warning"
                                  : "default"
                            }
                          >
                            {rule.severity === "danger"
                              ? "Danger"
                              : rule.severity === "warning"
                                ? "Caution"
                                : "Safe"}
                          </Badge>
                        </TableCell>
                        <TableCell className="text-right font-semibold">
                          {rule.pointsDeducted > 0 ? (
                            <span className="text-down">−{rule.pointsDeducted}</span>
                          ) : (
                            <span className="text-muted">0</span>
                          )}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </CardContent>
            </Card>
          </div>
        </TabsContent>

        <TabsContent value="holders">
          <Card>
            <CardHeader className="border-b border-line pb-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <CardTitle>Top Holders</CardTitle>
                  <CardDescription>
                    {holders.length > 0
                      ? `Top 10 control ${top10Total.toFixed(1)}% of supply (${holders.length} wallets returned)`
                      : "Holder distribution requires CoinGecko Analyst"}
                  </CardDescription>
                </div>
                {holders.length > 0 && (
                  <Badge variant={top10Total >= 50 ? "warning" : "default"}>
                    Top 10: {top10Total.toFixed(1)}%
                  </Badge>
                )}
              </div>
            </CardHeader>
            <CardContent className="pt-4">
              {holders.length > 0 ? (
                <>
                  <div className="mb-4">
                    <div className="flex h-3 overflow-hidden rounded-full bg-panel-2" aria-label="Top holder share distribution">
                      {top10.slice(0, 6).map((h, i) => (
                        <div
                          key={h.address}
                          style={{
                            width: `${Math.max(0.5, h.sharePct)}%`,
                            backgroundColor: holderTokenColors[i % holderTokenColors.length],
                          }}
                          title={`${shortAddress(h.address)}: ${h.sharePct.toFixed(2)}%`}
                        />
                      ))}
                      <div style={{ width: `${others}%` }} className="bg-line-2/60" />
                    </div>
                    <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-muted tabular-nums">
                      {top10.slice(0, 4).map((h, i) => (
                        <span key={h.address} className="inline-flex items-center gap-1.5">
                          <span
                            className="h-2 w-2 rounded-full"
                            style={{ backgroundColor: holderTokenColors[i % holderTokenColors.length] }}
                          />
                          #{i + 1}: {h.sharePct.toFixed(1)}%
                        </span>
                      ))}
                      <span>Remaining: {others.toFixed(1)}%</span>
                    </div>
                  </div>

                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>
                          <button
                            type="button"
                            onClick={() => toggleHolderSort("rank")}
                            className="inline-flex items-center gap-1 uppercase hover:text-ink cursor-pointer"
                          >
                            # {holderSort.key === "rank" ? (holderSort.dir === "asc" ? "↑" : "↓") : ""}
                          </button>
                        </TableHead>
                        <TableHead>Address</TableHead>
                        <TableHead>
                          <button
                            type="button"
                            onClick={() => toggleHolderSort("share")}
                            className="inline-flex items-center gap-1 uppercase hover:text-ink cursor-pointer"
                          >
                            Share % {holderSort.key === "share" ? (holderSort.dir === "asc" ? "↑" : "↓") : ""}
                          </button>
                        </TableHead>
                        <TableHead className="text-right">
                          <button
                            type="button"
                            onClick={() => toggleHolderSort("balance")}
                            className="inline-flex items-center gap-1 uppercase hover:text-ink cursor-pointer"
                          >
                            Balance (USD) {holderSort.key === "balance" ? (holderSort.dir === "asc" ? "↑" : "↓") : ""}
                          </button>
                        </TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {sortedHolders.map((h) => (
                        <TableRow key={`${h.rank}-${h.address}`}>
                          <TableCell className="text-muted">{h.rank}</TableCell>
                          <TableCell>
                            <div className="flex items-center gap-2">
                              <code className="font-mono text-xs text-ink">{shortAddress(h.address)}</code>
                              <CopyInlineButton text={h.address} />
                            </div>
                          </TableCell>
                          <TableCell>
                            <div className="flex items-center gap-2.5">
                              <span className="w-14 font-medium text-ink">{h.sharePct.toFixed(2)}%</span>
                              <div className="hidden h-1.5 w-24 overflow-hidden rounded-full bg-panel-2 sm:block">
                                <div
                                  className="h-full rounded-full bg-up"
                                  style={{ width: `${Math.min(100, Math.max(2, h.sharePct))}%` }}
                                />
                              </div>
                            </div>
                          </TableCell>
                          <TableCell className="text-right font-medium text-ink">
                            {h.balanceUsd != null ? fmtUsd(h.balanceUsd) : "Missing data"}
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </>
              ) : (
                <div className="rounded-xl border border-line bg-panel-2/60 p-6 text-center">
                  <div className="text-sm font-semibold text-ink">Top holder data needs a CoinGecko Analyst key.</div>
                  <p className="mt-1 text-xs text-muted">
                    {report.dataSource === "public-geckoterminal"
                      ? "This run used the public GeckoTerminal endpoint, which does not expose top holder shares."
                      : "CoinGecko returned no holder list for this token."}
                  </p>
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="markets">
          <Card>
            <CardHeader className="border-b border-line pb-3">
              <CardTitle>Markets</CardTitle>
              <CardDescription>Top liquidity pool returned by CoinGecko for this token.</CardDescription>
            </CardHeader>
            <CardContent className="pt-4">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>DEX</TableHead>
                    <TableHead>Pair / Pool</TableHead>
                    <TableHead className="text-right">Price</TableHead>
                    <TableHead className="text-right">Liquidity</TableHead>
                    <TableHead className="text-right">24h volume</TableHead>
                    <TableHead className="text-right">24h change</TableHead>
                    <TableHead className="text-right">Pool age</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  <TableRow>
                    <TableCell className="font-medium text-ink">{t.topPoolDex ?? "Missing data"}</TableCell>
                    <TableCell>
                      <div className="flex flex-wrap items-center gap-2">
                        <TokenAvatar src={t.imageUrl} symbol={t.symbol} name={t.name} size="xs" />
                        <span className="font-medium text-ink">{t.symbol ?? "Token"}</span>
                        {t.topPoolAddress ? (
                          <>
                            <code className="font-mono text-xs text-muted">{shortAddress(t.topPoolAddress)}</code>
                            <CopyInlineButton text={t.topPoolAddress} />
                          </>
                        ) : (
                          <span className="text-xs text-muted">Missing data</span>
                        )}
                      </div>
                    </TableCell>
                    <TableCell className="text-right font-medium text-ink">{fmtPrice(t.priceUsd)}</TableCell>
                    <TableCell className="text-right font-medium text-ink">
                      {t.liquidityUsd != null ? fmtUsd(t.liquidityUsd) : "Missing data"}
                    </TableCell>
                    <TableCell className="text-right font-medium text-ink">
                      {t.volume24hUsd != null ? fmtUsd(t.volume24hUsd) : "Missing data"}
                    </TableCell>
                    <TableCell
                      className={`text-right font-semibold ${
                        t.priceChange24hPct == null
                          ? "text-muted"
                          : t.priceChange24hPct >= 0
                            ? "text-up"
                            : "text-down"
                      }`}
                    >
                      {t.priceChange24hPct == null ? "24h change unavailable" : fmtPct(t.priceChange24hPct)}
                    </TableCell>
                    <TableCell className="text-right text-muted">
                      {t.poolAgeDays != null ? `${t.poolAgeDays.toFixed(1)}d` : "Missing data"}
                    </TableCell>
                  </TableRow>
                </TableBody>
              </Table>
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>

      {/* 6: AI Research Memo */}
      {report.memo && (
        <Card interactive className="animate-card-enter">
          <CardHeader className="border-b border-line pb-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <CardTitle className="text-base">AI research memo</CardTitle>
              <Badge variant={report.memo.source === "llm" ? "info" : "secondary"}>
                {report.memo.source === "llm" ? "LLM" : "Rule-based"}
              </Badge>
            </div>
            <CardDescription>
              Plain-English summary grounded strictly in fetched metrics. The LLM never sets the risk score.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4 pt-4">
            <ul className="list-disc space-y-2 pl-5 text-sm leading-relaxed text-ink">
              {report.memo.findings.map((finding, i) => (
                <li key={i}>{finding}</li>
              ))}
            </ul>
            <div className="rounded-xl border border-line bg-panel-2/70 p-3.5 text-sm leading-relaxed">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-semibold uppercase tracking-wider text-muted">Conclusion</span>
                <span className="text-xs font-semibold text-ink tabular-nums">
                  Risk score: {risk.score}/100 ({risk.band})
                </span>
              </div>
              <p className="mt-1.5 text-ink">{report.memo.conclusion}</p>
            </div>
            <p className="text-xs text-muted">Not financial advice.</p>
          </CardContent>
        </Card>
      )}

      {/* 7: Actions row */}
      <Card className="p-3.5">
        <div className="flex flex-wrap items-center gap-2">
          <Button onClick={onAddToWatchlist} disabled={watchlistAdded}>
            {watchlistAdded ? "On watchlist" : "+ Add to watchlist"}
          </Button>
          <Button variant="outline" onClick={copyReportLink}>
            {copiedLink ? "Copied report link" : "Copy report link"}
          </Button>
          <Button variant="secondary" onClick={onReanalyze}>
            Re-analyze
          </Button>
          <div className="flex-1" />
          {t.topPoolAddress && (
            <Button variant="ghost" size="sm" asChild className="text-info hover:text-info">
              <a
                href={`https://www.geckoterminal.com/solana/pools/${t.topPoolAddress}`}
                target="_blank"
                rel="noreferrer"
              >
                GeckoTerminal ↗
              </a>
            </Button>
          )}
          <Button variant="ghost" size="sm" asChild className="text-info hover:text-info">
            <a href={`https://solscan.io/token/${report.address}`} target="_blank" rel="noreferrer">
              Solscan ↗
            </a>
          </Button>
        </div>
      </Card>

      <p className="text-center text-xs text-muted tabular-nums">
        Updated {new Date(report.createdAt).toUTCString()} · Risk model v1.0 · Not financial advice.
      </p>
    </div>
  );
}
