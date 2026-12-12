import { useEffect, useRef, useState } from "react";
import { AreaSeries, ColorType, createChart, type Time } from "lightweight-charts";
import { api, type ChartResponse, type TokenInfoResponse } from "../services/api";
import { hexWithAlpha, readChartThemeTokens, type Theme } from "../hooks/useTheme";
import { fmtPct, fmtPrice, fmtUsd, shortAddress } from "../utils/format";
import { Badge } from "./ui/badge";
import { Button } from "./ui/button";
import { Input } from "./ui/input";
import TokenAvatar from "./TokenAvatar";

export function isLikelyAddress(v: string): boolean {
  return /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(v.trim());
}

function Sparkline({ points, theme }: { points: ChartResponse["points"]; theme: Theme }) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const container = ref.current;
    if (!container) return;

    const ordered = [...points]
      .map((p) => ({ sec: Math.floor(p.time / 1000), close: p.close }))
      .filter((p) => Number.isFinite(p.sec) && Number.isFinite(p.close))
      .sort((a, b) => a.sec - b.sec)
      .filter((p, i, arr) => i === 0 || p.sec > arr[i - 1].sec);

    if (ordered.length < 2) return;

    const t = readChartThemeTokens();
    const chart = createChart(container, {
      width: 112,
      height: 36,
      layout: { background: { type: ColorType.Solid, color: "transparent" }, textColor: t.muted },
      grid: { vertLines: { visible: false }, horzLines: { visible: false } },
      rightPriceScale: { visible: false },
      leftPriceScale: { visible: false },
      timeScale: { visible: false },
      crosshair: { mode: 0 },
      handleScroll: false,
      handleScale: false,
    });

    const up = ordered[ordered.length - 1].close >= ordered[0].close;
    const lineColor = up ? t.up : t.down;
    const series = chart.addSeries(AreaSeries, {
      lineColor,
      topColor: hexWithAlpha(lineColor, 0.28),
      bottomColor: hexWithAlpha(lineColor, 0),
      lineWidth: 2,
      priceLineVisible: false,
      lastValueVisible: false,
    });

    series.setData(ordered.map((p) => ({ time: p.sec as Time, value: p.close })));
    chart.timeScale().fitContent();

    return () => {
      chart.remove();
    };
  }, [points, theme]);

  if (points.length < 2) {
    return (
      <div className="flex h-9 w-[112px] shrink-0 items-center justify-center rounded-lg border border-line bg-panel-2/60 text-[11px] text-muted">
        No chart
      </div>
    );
  }

  return <div ref={ref} className="h-9 w-[112px] shrink-0" aria-hidden="true" />;
}

/**
 * Phantom-style search: glass container, paste/clear/Enter, focus glow,
 * loading shimmer on Analyze, and live preview card with sparkline.
 */
export default function SearchBar({
  value,
  onChange,
  onAnalyze,
  loading,
  theme,
  autoFocus,
  compact = false,
}: {
  value: string;
  onChange: (v: string) => void;
  onAnalyze: (address: string) => void;
  loading: boolean;
  theme: Theme;
  autoFocus?: boolean;
  compact?: boolean;
}) {
  const [preview, setPreview] = useState<TokenInfoResponse | null>(null);
  const [chartPoints, setChartPoints] = useState<ChartResponse["points"]>([]);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [previewError, setPreviewError] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const [pasteHint, setPasteHint] = useState<string | null>(null);

  const rootRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const timerRef = useRef<number | undefined>(undefined);

  useEffect(() => {
    const onPointerDown = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener("mousedown", onPointerDown);
    return () => document.removeEventListener("mousedown", onPointerDown);
  }, []);

  useEffect(() => {
    window.clearTimeout(timerRef.current);
    const trimmed = value.trim();

    if (!trimmed) {
      setPreview(null);
      setChartPoints([]);
      setPreviewError(null);
      setPreviewLoading(false);
      setOpen(false);
      return;
    }

    if (!isLikelyAddress(trimmed)) {
      setPreview(null);
      setChartPoints([]);
      setPreviewLoading(false);
      if (trimmed.length >= 12) {
        setPreviewError("Address does not look like a valid Solana mint (expected 32–44 base58 characters).");
        setOpen(true);
      } else {
        setPreviewError(null);
        setOpen(false);
      }
      return;
    }

    let cancelled = false;
    setPreviewLoading(true);
    setPreviewError(null);
    setOpen(true);

    timerRef.current = window.setTimeout(() => {
      Promise.allSettled([api.getToken(trimmed), api.getChart(trimmed)])
        .then(([tokenRes, chartRes]) => {
          if (cancelled) return;
          if (tokenRes.status === "fulfilled") {
            setPreview(tokenRes.value);
            setPreviewError(null);
            setChartPoints(chartRes.status === "fulfilled" ? chartRes.value.points : []);
          } else {
            setPreview(null);
            setChartPoints([]);
            const reason = tokenRes.reason;
            setPreviewError(reason instanceof Error ? reason.message : "Could not load token preview.");
          }
          setOpen(true);
        })
        .finally(() => {
          if (!cancelled) setPreviewLoading(false);
        });
    }, 350);

    return () => {
      cancelled = true;
      window.clearTimeout(timerRef.current);
    };
  }, [value]);

  async function handlePaste() {
    setPasteHint(null);
    try {
      const text = await navigator.clipboard.readText();
      const cleaned = text.trim();
      if (cleaned) {
        onChange(cleaned);
        inputRef.current?.focus();
      } else {
        setPasteHint("Clipboard is empty.");
      }
    } catch {
      inputRef.current?.focus();
      setPasteHint("Clipboard blocked — press Ctrl+V to paste.");
    }
  }

  function handleClear() {
    onChange("");
    setPreview(null);
    setChartPoints([]);
    setPreviewError(null);
    setPasteHint(null);
    setOpen(false);
    inputRef.current?.focus();
  }

  const t = preview?.token;
  const verified = preview?.verified === true;
  const validAddress = isLikelyAddress(value);

  return (
    <div ref={rootRef} className={compact ? "relative w-full" : "relative mx-auto w-full max-w-3xl"}>
      <div className={compact ? "" : "glass-card p-1 sm:p-1.5"}>
        <form
          className="flex flex-col gap-2 sm:flex-row sm:items-center"
          onSubmit={(e) => {
            e.preventDefault();
            const trimmed = value.trim();
            if (!trimmed) return;
            if (!isLikelyAddress(trimmed)) {
              setPreviewError("Enter a valid Solana token mint address (32–44 base58 characters).");
              setOpen(true);
              return;
            }
            setOpen(false);
            onAnalyze(trimmed);
          }}
        >
          <div className="relative flex-1">
            <Input
              ref={inputRef}
              value={value}
              onChange={(e) => {
                setPasteHint(null);
                onChange(e.target.value);
              }}
              onFocus={() => {
                if (preview || previewError || previewLoading) setOpen(true);
              }}
              onKeyDown={(e) => {
                if (e.key === "Escape") setOpen(false);
              }}
              placeholder="Paste a Solana token mint address (e.g. DezXAZ8z…)"
              aria-label="Solana token address"
              spellCheck={false}
              autoComplete="off"
              autoFocus={autoFocus}
              className={`${compact ? "h-10 pr-28 text-sm" : "h-12 pr-32 text-sm sm:text-base"} font-mono`}
            />
            <div className="absolute right-1.5 top-1/2 flex -translate-y-1/2 items-center gap-1">
              {value.length > 0 && (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={handleClear}
                  aria-label="Clear address"
                  className="h-7 px-2 text-xs text-muted hover:text-ink"
                >
                  Clear
                </Button>
              )}
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={handlePaste}
                aria-label="Paste address from clipboard"
                className="h-7 px-2.5 text-xs"
              >
                Paste
              </Button>
            </div>
          </div>

          <Button
            type="submit"
            disabled={loading || !value.trim()}
            size={compact ? "default" : "lg"}
            className={`${compact ? "h-10 px-5" : "h-12 px-6"} shrink-0 ${loading ? "btn-loading-shimmer" : ""}`}
          >
            {loading ? "Analyzing…" : "Analyze"}
          </Button>
        </form>
      </div>

      {pasteHint && (
        <p className="mt-1.5 text-xs text-muted" role="status">
          {pasteHint}
        </p>
      )}

      {open && (previewLoading || preview || previewError) && (
        <div
          className="glass-hero animate-tab-content absolute left-0 right-0 top-full z-30 mt-2 p-3.5"
          role="region"
          aria-label="Token live preview"
        >
          {previewLoading && !preview && !previewError && (
            <div className="flex items-center justify-between text-xs text-muted">
              <span>Fetching live price and mint check for {shortAddress(value.trim())}…</span>
              <span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-line-2 border-t-up" />
            </div>
          )}

          {previewError && (
            <div className="flex items-center justify-between gap-3">
              <div className="min-w-0">
                <div className="text-xs font-semibold text-down">Preview unavailable</div>
                <p className="mt-0.5 text-xs text-muted">{previewError}</p>
              </div>
              {validAddress && (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    setOpen(false);
                    onAnalyze(value.trim());
                  }}
                >
                  Run full check
                </Button>
              )}
            </div>
          )}

          {preview && t && (
            <button
              type="button"
              className="flex w-full flex-wrap items-center gap-3.5 rounded-xl p-1.5 text-left transition-colors duration-150 hover:bg-panel-2/60 sm:flex-nowrap cursor-pointer"
              onClick={() => {
                setOpen(false);
                onAnalyze(value.trim());
              }}
            >
              <TokenAvatar src={t.imageUrl} symbol={t.symbol} name={t.name} size="md" />
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="truncate text-sm font-semibold text-ink">
                    {t.name ?? "Unknown token"}
                  </span>
                  <span className="text-xs font-medium text-muted">{t.symbol ?? "—"}</span>
                  <Badge variant={verified ? "default" : "warning"}>
                    {verified ? "Verified" : "Unverified"}
                  </Badge>
                  {t.liquidityUsd != null && t.liquidityUsd < 50_000 && (
                    <Badge variant="destructive">Low liquidity</Badge>
                  )}
                </div>
                <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-muted tabular-nums">
                  <span className="font-semibold text-ink">{fmtPrice(t.priceUsd)}</span>
                  <span
                    className={
                      t.priceChange24hPct == null
                        ? "text-muted"
                        : t.priceChange24hPct >= 0
                          ? "font-medium text-up"
                          : "font-medium text-down"
                    }
                  >
                    {t.priceChange24hPct == null
                      ? "24h change unavailable"
                      : `${fmtPct(t.priceChange24hPct)} 24h`}
                  </span>
                  <span>MCap {fmtUsd(t.marketCapUsd ?? t.fdvUsd)}</span>
                  <span>Liq {fmtUsd(t.liquidityUsd)}</span>
                </div>
              </div>
              <div className="hidden sm:block">
                <Sparkline points={chartPoints} theme={theme} />
              </div>
              <span className="shrink-0 text-xs font-semibold text-up">
                Open report →
              </span>
            </button>
          )}
        </div>
      )}
    </div>
  );
}
