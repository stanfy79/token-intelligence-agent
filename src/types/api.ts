export interface RiskRule {
  id: string;
  label: string;
  value: string;
  pointsDeducted: number;
  severity: "info" | "warning" | "danger";
  detail: string;
}

export interface AnalysisReport {
  id: string;
  address: string;
  status: "pending" | "done" | "failed";
  createdAt: string;
  dataSource: "coingecko-analyst" | "public-geckoterminal";
  error?: string;
  verified?: boolean;
  token?: {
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
    poolAgeDays: number | null;
    buyCount24h: number | null;
    sellCount24h: number | null;
  };
  holders?: { address: string; sharePct: number; balanceUsd: number | null }[];
  ohlcv?: { time: number; open: number; high: number; low: number; close: number; volume: number }[];
  drawdown24hPct?: number | null;
  mintCheck?: { exists: boolean; mintAuthorityLive: boolean | null; freezeAuthorityLive: boolean | null; supply: string | null; decimals: number | null };
  risk?: { score: number; band: "Safe" | "Caution" | "Danger"; rules: RiskRule[]; missingData: string[] };
  memo?: { findings: string[]; conclusion: string; source: "rule-based" | "llm" };
}

export interface WatchlistItem {
  id: string;
  address: string;
  name: string | null;
  symbol: string | null;
  imageUrl?: string | null;
  priceUsd: number | null;
  priceChange24hPct: number | null;
  liquidityUsd: number | null;
  riskScore: number | null;
  riskBand: string | null;
  addedAt: string;
}

export interface Health {
  ok: boolean;
  dataSource: "coingecko-analyst" | "public-geckoterminal";
  coingeckoKeyConfigured: boolean;
  llmConfigured: boolean;
}
