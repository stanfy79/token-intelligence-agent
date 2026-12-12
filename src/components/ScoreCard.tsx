import { useEffect, useState } from "react";
import type { AnalysisReport } from "../types/api";
import { usePrefersReducedMotion } from "../hooks/useTheme";
import { fmtNum, fmtPct, fmtPrice, fmtUsd, shortAddress } from "../utils/format";
import { Badge } from "./ui/badge";
import { Card, CardContent } from "./ui/card";
import TokenAvatar from "./TokenAvatar";

export function useCountUpValue(target: number | null, durationMs: number): number | null {
  const reducedMotion = usePrefersReducedMotion();
  const [value, setValue] = useState<number | null>(() =>
    target == null || reducedMotion ? target : 0,
  );

  useEffect(() => {
    if (target == null) {
      setValue(null);
      return;
    }
    if (reducedMotion || durationMs <= 0) {
      setValue(target);
      return;
    }

    let rafId = 0;
    const start = performance.now();

    const tick = (now: number) => {
      const elapsed = now - start;
      const progress = Math.min(1, elapsed / durationMs);
      // easeOutCubic
      const eased = 1 - Math.pow(1 - progress, 3);
      setValue(target * eased);
      if (progress < 1) {
        rafId = window.requestAnimationFrame(tick);
      } else {
        setValue(target);
      }
    };

    setValue(0);
    rafId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(rafId);
  }, [target, durationMs, reducedMotion]);

  return value;
}

/**
 * RugCheck-style hero glass score card:
 * Left: token identity, truncated mint with copy, Verified/Unverified badge.
 * Center: 0-100 animated score dial with Safe / Caution / Danger band.
 * Right: dense 8-metric market summary grid with 400ms number count-up.
 * Below: Risks box listing every fired rule or a green all-clear line.
 */
export default function ScoreCard({ report }: { report: AnalysisReport }) {
  const [copied, setCopied] = useState(false);
  const reducedMotion = usePrefersReducedMotion();

  const t = report.token!;
  const risk = report.risk!;
  const fired = risk.rules.filter((r) => r.pointsDeducted > 0);

  // The backend Verified value is authoritative: both mint and freeze authorities revoked.
  const verified = report.verified === true;
  const change = t.priceChange24hPct;

  const animatedScore = useCountUpValue(risk.score, 800) ?? risk.score;
  const displayedScore = Math.round(animatedScore);
  const [arcScore, setArcScore] = useState<number>(() => (reducedMotion ? risk.score : 0));

  useEffect(() => {
    if (reducedMotion) {
      setArcScore(risk.score);
      return;
    }
    setArcScore(0);
    const raf = window.requestAnimationFrame(() => {
      setArcScore(risk.score);
    });
    return () => window.cancelAnimationFrame(raf);
  }, [risk.score, reducedMotion, report.id]);

  const animPrice = useCountUpValue(t.priceUsd, 400);
  const animMcap = useCountUpValue(t.marketCapUsd, 400);
  const animFdv = useCountUpValue(t.fdvUsd, 400);
  const animVol = useCountUpValue(t.volume24hUsd, 400);
  const animLiq = useCountUpValue(t.liquidityUsd, 400);

  const strokeToken =
    risk.band === "Safe"
      ? "var(--color-up)"
      : risk.band === "Caution"
        ? "var(--color-warn)"
        : "var(--color-down)";
  const bandTextClass =
    risk.band === "Safe" ? "text-up" : risk.band === "Caution" ? "text-warn" : "text-down";
  const bandRange =
    risk.band === "Safe" ? "70–100" : risk.band === "Caution" ? "40–69" : "0–39";

  const radius = 48;
  const circumference = 2 * Math.PI * radius;

  async function copyMint() {
    try {
      await navigator.clipboard.writeText(report.address);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopied(false);
    }
  }

  const keyStats: { label: string; value: string; tone?: "up" | "down" | "muted" }[] = [
    { label: "Price", value: fmtPrice(animPrice) },
    {
      label: "24h change",
      value: change == null ? "24h change unavailable" : fmtPct(change),
      tone: change == null ? "muted" : change >= 0 ? "up" : "down",
    },
    { label: "Market cap", value: t.marketCapUsd != null ? fmtUsd(animMcap) : "Missing data" },
    { label: "FDV", value: t.fdvUsd != null ? fmtUsd(animFdv) : "Missing data" },
    { label: "24h volume", value: t.volume24hUsd != null ? fmtUsd(animVol) : "Missing data" },
    { label: "Liquidity", value: t.liquidityUsd != null ? fmtUsd(animLiq) : "Missing data" },
    {
      label: "Pool age",
      value: t.poolAgeDays != null ? `${t.poolAgeDays.toFixed(1)}d` : "Missing data",
    },
    {
      label: "24h buys / sells",
      value:
        t.buyCount24h != null || t.sellCount24h != null
          ? `${fmtNum(t.buyCount24h)} / ${fmtNum(t.sellCount24h)}`
          : "Missing data",
    },
  ];

  return (
    <div className="space-y-4 mt-20">
      <Card glass="hero" className="animate-card-enter">
        <CardContent className="grid gap-6 pt-5 lg:grid-cols-12 lg:items-center">
          {/* Left: Identity & verification */}
          <div className="flex items-start gap-3.5 lg:col-span-4">
            <TokenAvatar src={t.imageUrl} symbol={t.symbol} name={t.name} size="lg" />
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="truncate text-lg font-bold tracking-tight text-ink">
                  {t.name ?? "Unknown token"}
                </h1>
                <span className="text-sm font-semibold text-muted">{t.symbol ?? "—"}</span>
              </div>

              <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                <Badge variant={verified ? "default" : "warning"}>
                  {verified ? "Verified" : "Unverified"}
                </Badge>
                <Badge variant="secondary">
                  {report.dataSource === "coingecko-analyst" ? "CoinGecko Analyst" : "Public GeckoTerminal"}
                </Badge>
              </div>

              <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-muted">
                <span>Solana SPL</span>
                <span>·</span>
                <code className="rounded-md border border-line bg-panel-2/80 px-1.5 py-0.5 font-mono text-[11px] text-ink">
                  {shortAddress(report.address)}
                </code>
                <button
                  type="button"
                  onClick={copyMint}
                  aria-label="Copy mint address"
                  className="rounded-md border border-line bg-panel-2 px-2 py-0.5 text-[11px] font-medium text-muted transition-colors duration-150 hover:border-line-2 hover:text-ink cursor-pointer"
                >
                  {copied ? "Copied" : "Copy"}
                </button>
              </div>
              <p className="mt-1.5 text-[11px] text-muted">
                Verified requires mint and freeze authorities both revoked onchain.
              </p>
            </div>
          </div>

          {/* Center: Big Animated Score Dial */}
          <div className="flex items-center gap-4 border-y border-line py-4 lg:col-span-3 lg:justify-center lg:border-x lg:border-y-0 lg:px-4 lg:py-0">
            <div className="relative h-[112px] w-[112px] shrink-0">
              <svg width="112" height="112" viewBox="0 0 112 112" className="-rotate-90" aria-hidden="true">
                <circle
                  cx="56"
                  cy="56"
                  r={radius}
                  fill="none"
                  stroke="var(--color-line)"
                  strokeWidth="9"
                />
                <circle
                  cx="56"
                  cy="56"
                  r={radius}
                  fill="none"
                  stroke={strokeToken}
                  strokeWidth="9"
                  strokeLinecap="round"
                  strokeDasharray={circumference}
                  strokeDashoffset={circumference * (1 - arcScore / 100)}
                  style={{
                    transition: reducedMotion
                      ? "none"
                      : "stroke-dashoffset 800ms cubic-bezier(0.22, 1, 0.36, 1)",
                  }}
                />
              </svg>
              <div className="absolute inset-0 grid place-items-center text-center">
                <div>
                  <div className={`text-3xl font-bold leading-none tabular-nums ${bandTextClass}`}>
                    {displayedScore}
                  </div>
                  <div className="mt-1 text-[11px] text-muted tabular-nums">/ 100</div>
                </div>
              </div>
            </div>

            <div className="min-w-0">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-muted">Risk score</div>
              <div className="mt-1 flex items-center gap-2">
                <Badge
                  variant={
                    risk.band === "Safe"
                      ? "default"
                      : risk.band === "Caution"
                        ? "warning"
                        : "destructive"
                  }
                  className="text-xs font-semibold"
                >
                  {risk.band}
                </Badge>
                <span className="text-xs text-muted tabular-nums">({bandRange})</span>
              </div>
              <p className="mt-2 text-xs leading-snug text-muted">
                Starts at 100 and subtracts fired rule deductions (minimum 0). Higher is safer.
              </p>
            </div>
          </div>

          {/* Right: Key stats grid */}
          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4 lg:col-span-5 lg:grid-cols-2 xl:grid-cols-4">
            {keyStats.map((stat) => (
              <div key={stat.label} className="min-w-0 rounded-xl border border-line/80 bg-panel-2/65 px-3 py-2">
                <div className="truncate text-[11px] text-muted">{stat.label}</div>
                <div
                  className={`mt-0.5 font-semibold tabular-nums ${
                    stat.label === "Price"
                      ? "break-all text-xs leading-5"
                      : "truncate text-sm"
                  } ${
                    stat.tone === "up"
                      ? "text-up"
                      : stat.tone === "down"
                        ? "text-down"
                        : stat.value === "Missing data"
                          ? "text-muted"
                          : "text-ink"
                  }`}
                >
                  {stat.value}
                </div>
              </div>
            ))}
          </div>
        </CardContent>
      </Card>

      {/* Risks box directly under the score card */}
      <Card
        interactive
        className="animate-card-enter"
        style={reducedMotion ? undefined : { animationDelay: "50ms" }}
      >
        <CardContent className="pt-4">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line pb-3">
            <div className="flex items-center gap-2">
              <h2 className="text-sm font-semibold text-ink">Risks</h2>
              <Badge variant={fired.length === 0 ? "default" : risk.band === "Danger" ? "destructive" : "warning"}>
                {fired.length === 0 ? "0 flags" : `${fired.length} flag${fired.length === 1 ? "" : "s"} fired`}
              </Badge>
            </div>
            <span className="text-xs text-muted">
              Checked {risk.rules.length} rule{risk.rules.length === 1 ? "" : "s"}
            </span>
          </div>

          {fired.length === 0 ? (
            <div className="mt-3 flex items-center gap-2 rounded-xl border border-up/30 bg-up/10 px-3.5 py-2.5 text-sm font-medium text-up">
              <span className="h-2 w-2 rounded-full bg-up" aria-hidden="true" />
              No major risk flags fired.
            </div>
          ) : (
            <div className="mt-3 divide-y divide-line/70">
              {fired.map((rule) => (
                <div key={rule.id} className="flex flex-col gap-2 py-2.5 first:pt-0 last:pb-0 sm:flex-row sm:items-center sm:justify-between">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge variant={rule.severity === "danger" ? "destructive" : "warning"}>
                        {rule.severity === "danger" ? "Danger" : "Warning"}
                      </Badge>
                      <span className="text-sm font-semibold text-ink">{rule.label}</span>
                      <span className="text-xs font-medium text-ink tabular-nums">({rule.value})</span>
                    </div>
                    <p className="mt-1 text-xs leading-relaxed text-muted">{rule.detail}</p>
                  </div>
                  <div className="shrink-0 text-left sm:text-right">
                    <span className="inline-block rounded-md border border-down/30 bg-down/10 px-2 py-0.5 text-xs font-semibold text-down tabular-nums">
                      −{rule.pointsDeducted} pts
                    </span>
                  </div>
                </div>
              ))}
            </div>
          )}

          {risk.missingData.length > 0 && (
            <p className="mt-3 border-t border-line/70 pt-2.5 text-xs text-muted">
              Unavailable checks ({risk.missingData.join(", ")})
              {report.dataSource === "public-geckoterminal"
                ? " — public GeckoTerminal does not include all holder/security metrics; a CoinGecko Analyst key unlocks them."
                : " — not returned by upstream for this token."}
            </p>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
