import type { AnalysisReport, Health, WatchlistItem } from "../types/api";

const BASE = import.meta.env.VITE_API_URL ?? "";

async function request<T>(path: string, options?: RequestInit): Promise<T> {
  const res = await fetch(`${BASE}${path}`, {
    ...options,
    headers: { "content-type": "application/json", ...(options?.headers ?? {}) },
  });
  if (res.status === 204) return undefined as T;
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error((json as { error?: string }).error ?? `Request failed: HTTP ${res.status}`);
  return json as T;
}

export interface TokenInfoResponse {
  dataSource: "coingecko-analyst" | "public-geckoterminal";
  verified: boolean;
  token: {
    name: string | null;
    symbol: string | null;
    imageUrl?: string | null;
    priceUsd: number | null;
    priceChange24hPct: number | null;
    marketCapUsd: number | null;
    fdvUsd: number | null;
    volume24hUsd: number | null;
    liquidityUsd: number | null;
    holderCount: number | null;
    topPoolAddress: string | null;
    topPoolDex: string | null;
    poolCreatedAt: string | null;
    buyCount24h: number | null;
    sellCount24h: number | null;
  };
  mint: { exists: boolean; mintAuthorityLive: boolean | null; freezeAuthorityLive: boolean | null; supply: string | null; decimals: number | null };
}

export interface ChartResponse {
  dataSource: "coingecko-analyst" | "public-geckoterminal";
  poolAddress: string;
  points: { time: number; open: number; high: number; low: number; close: number; volume: number }[];
  baseAddress: string | null;
  quoteAddress: string | null;
}

export const api = {
  health: () => request<Health>("/api/health"),
  getToken: (address: string) => request<TokenInfoResponse>(`/api/tokens/${encodeURIComponent(address)}`),
  getChart: (address: string, range: "24H" | "7D" | "30D" = "24H") =>
    request<ChartResponse>(`/api/tokens/${encodeURIComponent(address)}/chart?range=${range}`),
  startAnalysis: (address: string) =>
    request<{ id: string; address: string; status: string; dataSource: string }>("/api/analysis", {
      method: "POST",
      body: JSON.stringify({ address }),
    }),
  getAnalysis: (id: string) => request<AnalysisReport>(`/api/analysis/${id}`),
  history: () => request<AnalysisReport[]>("/api/analysis/history"),
  watchlist: () => request<WatchlistItem[]>("/api/watchlist"),
  addToWatchlist: (address: string) =>
    request<WatchlistItem>("/api/watchlist", { method: "POST", body: JSON.stringify({ address }) }),
  removeFromWatchlist: (id: string) => request<void>(`/api/watchlist/${id}`, { method: "DELETE" }),
};

export async function pollAnalysis(id: string, onUpdate: (r: AnalysisReport) => void): Promise<AnalysisReport> {
  for (let i = 0; i < 60; i++) {
    const report = await api.getAnalysis(id);
    onUpdate(report);
    if (report.status === "done" || report.status === "failed") return report;
    await new Promise((r) => setTimeout(r, 2000));
  }
  throw new Error("Analysis is taking too long. Please try again.");
}
