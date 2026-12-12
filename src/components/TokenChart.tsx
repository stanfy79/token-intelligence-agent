import { useEffect, useMemo, useRef, useState } from "react";
import {
  AreaSeries,
  CandlestickSeries,
  ColorType,
  createChart,
  type IChartApi,
  type ISeriesApi,
  type Time,
} from "lightweight-charts";
import { api, type ChartResponse } from "../services/api";
import { hexWithAlpha, readChartThemeTokens, type Theme } from "../hooks/useTheme";
import { Skeleton } from "./ui/skeleton";

export type ChartMode = "candles" | "area";
export type ChartTimeframe = "24H" | "7D" | "30D";

interface OrderedPoint {
  sec: number;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

function priceFormatFor(points: OrderedPoint[]) {
  const sample = points[points.length - 1]?.close ?? 1;
  if (sample >= 1) return { type: "price" as const, precision: 2, minMove: 0.01 };
  if (sample >= 0.01) return { type: "price" as const, precision: 4, minMove: 0.0001 };
  if (sample >= 0.0001) return { type: "price" as const, precision: 6, minMove: 0.000001 };
  return { type: "price" as const, precision: 8, minMove: 0.00000001 };
}

function filterTimeframe(points: OrderedPoint[], timeframe: ChartTimeframe): OrderedPoint[] {
  if (points.length < 2) return points;
  const latest = points[points.length - 1].sec;
  const windowSec = timeframe === "24H" ? 24 * 3600 : timeframe === "7D" ? 7 * 86400 : 30 * 86400;
  return points.filter((p) => p.sec >= latest - windowSec);
}

/**
 * Real chart from CoinGecko OHLCV via TradingView Lightweight Charts.
 * Updates layout, grid, and series colors live when theme changes without losing data.
 */
export default function TokenChart({
  address,
  mode,
  timeframe = "24H",
  theme,
}: {
  address: string;
  mode: ChartMode;
  timeframe?: ChartTimeframe;
  theme: Theme;
}) {
  const containerRef = useRef<HTMLDivElement>(null);
  const chartRef = useRef<IChartApi | null>(null);
  const seriesRef = useRef<ISeriesApi<"Candlestick"> | ISeriesApi<"Area"> | null>(null);
  const seriesTypeRef = useRef<ChartMode | null>(null);
  const [rawChart, setRawChart] = useState<ChartResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    const t = readChartThemeTokens();
    const chart = createChart(container, {
      width: container.clientWidth,
      height: 340,
      layout: {
        background: { type: ColorType.Solid, color: t.panel },
        textColor: t.muted,
        fontSize: 11,
      },
      grid: {
        vertLines: { color: t.line },
        horzLines: { color: t.line },
      },
      rightPriceScale: { borderColor: t.line },
      timeScale: { borderColor: t.line, timeVisible: true, secondsVisible: false },
      crosshair: { mode: 0 },
    });
    chartRef.current = chart;

    const resize = () => {
      if (containerRef.current) {
        chart.applyOptions({ width: containerRef.current.clientWidth });
      }
    };
    const observer = typeof ResizeObserver !== "undefined" ? new ResizeObserver(resize) : null;
    observer?.observe(container);
    window.addEventListener("resize", resize);

    return () => {
      observer?.disconnect();
      window.removeEventListener("resize", resize);
      chart.remove();
      chartRef.current = null;
      seriesRef.current = null;
      seriesTypeRef.current = null;
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    setRawChart(null);

    api
      .getChart(address, timeframe)
      .then((res) => {
        if (cancelled) return;
        setRawChart(res);
      })
      .catch((e) => {
        if (cancelled) return;
        setError(e instanceof Error ? e.message : "CoinGecko data not returned for this pool.");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [address, timeframe]);

  const orderedPoints = useMemo<OrderedPoint[]>(() => {
    if (!rawChart) return [];
    return [...rawChart.points]
      .map((p) => ({
        sec: Math.floor(p.time / 1000),
        open: p.open,
        high: p.high,
        low: p.low,
        close: p.close,
        volume: p.volume,
      }))
      .filter((p) => Number.isFinite(p.sec))
      .sort((a, b) => a.sec - b.sec)
      .filter((p, i, arr) => i === 0 || p.sec > arr[i - 1].sec);
  }, [rawChart]);

  const visiblePoints = useMemo(
    () => filterTimeframe(orderedPoints, timeframe),
    [orderedPoints, timeframe],
  );

  const requiredWindow = timeframe === "24H" ? 24 * 3600 : timeframe === "7D" ? 7 * 86400 : 30 * 86400;
  const availableWindow =
    visiblePoints.length >= 2
      ? visiblePoints[visiblePoints.length - 1].sec - visiblePoints[0].sec
      : 0;
  const insufficientHistory =
    visiblePoints.length < 2 || availableWindow < requiredWindow * 0.5;
  const empty = !loading && !error && insufficientHistory;

  // Populate/update chart series when data or mode changes
  useEffect(() => {
    const chart = chartRef.current;
    if (!chart) return;

    if (seriesRef.current) {
      chart.removeSeries(seriesRef.current);
      seriesRef.current = null;
      seriesTypeRef.current = null;
    }

    if (loading || error || visiblePoints.length < 2) return;

    const t = readChartThemeTokens();
    const priceFormat = priceFormatFor(visiblePoints);

    if (mode === "candles") {
      const series = chart.addSeries(CandlestickSeries, {
        upColor: t.up,
        downColor: t.down,
        wickUpColor: t.up,
        wickDownColor: t.down,
        borderVisible: false,
        priceFormat,
      });
      series.setData(
        visiblePoints.map((p) => ({
          time: p.sec as Time,
          open: p.open,
          high: p.high,
          low: p.low,
          close: p.close,
        })),
      );
      seriesRef.current = series;
      seriesTypeRef.current = "candles";
    } else {
      const last = visiblePoints[visiblePoints.length - 1].close;
      const first = visiblePoints[0].close;
      const lineColor = last >= first ? t.up : t.down;
      const series = chart.addSeries(AreaSeries, {
        lineColor,
        topColor: hexWithAlpha(lineColor, 0.28),
        bottomColor: hexWithAlpha(lineColor, 0),
        lineWidth: 2,
        priceFormat,
      });
      series.setData(
        visiblePoints.map((p) => ({ time: p.sec as Time, value: p.close })),
      );
      seriesRef.current = series;
      seriesTypeRef.current = "area";
    }

    chart.applyOptions({ width: containerRef.current?.clientWidth ?? 0 });
    chart.timeScale().fitContent();
  }, [visiblePoints, mode, loading, error]);

  // Update chart colors seamlessly when theme changes without resetting data
  useEffect(() => {
    const chart = chartRef.current;
    if (!chart) return;
    // Wait a frame for CSS variables under [data-theme] to apply
    const raf = window.requestAnimationFrame(() => {
      const t = readChartThemeTokens();
      chart.applyOptions({
        layout: {
          background: { type: ColorType.Solid, color: t.panel },
          textColor: t.muted,
        },
        grid: {
          vertLines: { color: t.line },
          horzLines: { color: t.line },
        },
        rightPriceScale: { borderColor: t.line },
        timeScale: { borderColor: t.line },
      });

      if (seriesRef.current && seriesTypeRef.current === "candles") {
        (seriesRef.current as ISeriesApi<"Candlestick">).applyOptions({
          upColor: t.up,
          downColor: t.down,
          wickUpColor: t.up,
          wickDownColor: t.down,
        });
      } else if (seriesRef.current && seriesTypeRef.current === "area" && visiblePoints.length >= 2) {
        const last = visiblePoints[visiblePoints.length - 1].close;
        const first = visiblePoints[0].close;
        const lineColor = last >= first ? t.up : t.down;
        (seriesRef.current as ISeriesApi<"Area">).applyOptions({
          lineColor,
          topColor: hexWithAlpha(lineColor, 0.28),
          bottomColor: hexWithAlpha(lineColor, 0),
        });
      }
    });

    return () => window.cancelAnimationFrame(raf);
  }, [theme, visiblePoints]);

  return (
    <div>
      {loading && <Skeleton className="h-[340px] w-full" />}
      {error && (
        <div className="flex h-[340px] flex-col items-center justify-center rounded-xl border border-line bg-panel px-4 text-center">
          <div className="text-sm font-semibold text-ink">Chart unavailable</div>
          <p className="mt-1 max-w-md text-xs text-muted">{error}</p>
        </div>
      )}
      {empty && (
        <div className="flex h-[340px] flex-col items-center justify-center rounded-xl border border-line bg-panel px-4 text-center">
          <div className="text-sm font-semibold text-ink">Not enough chart data</div>
          <p className="mt-1 max-w-md text-xs text-muted">
            CoinGecko returned insufficient history to fill the selected {timeframe} range.
          </p>
        </div>
      )}
      <div
        ref={containerRef}
        className="w-full overflow-hidden rounded-xl border border-line bg-panel"
        style={{ display: loading || error || empty ? "none" : "block" }}
      />
    </div>
  );
}
