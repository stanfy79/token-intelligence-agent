import { randomUUID } from "crypto";
import fs from "fs";
import path from "path";
import { coingecko } from "./coingecko/coingecko.client";
import { checkMint, validateTokenAddress } from "./solana/solana.client";
import { computeRisk } from "./risk/risk";
import { writeMemo } from "./ai/memo";
import { ApiError } from "../utils/errors";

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
  risk?: ReturnType<typeof computeRisk>;
  memo?: { findings: string[]; conclusion: string; source: "rule-based" | "llm" };
}

const DATA_DIR = path.join(__dirname, "..", "..", "data");
const ANALYSES_FILE = path.join(DATA_DIR, "analyses.json");
const WATCHLIST_FILE = path.join(DATA_DIR, "watchlist.json");

function readJson<T>(file: string, fallback: T): T {
  try {
    return JSON.parse(fs.readFileSync(file, "utf8")) as T;
  } catch {
    return fallback;
  }
}
function writeJson(file: string, value: unknown) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  fs.writeFileSync(file, JSON.stringify(value, null, 2));
}

const jobs = new Map<string, AnalysisReport>();

function persist(report: AnalysisReport) {
  const all = readJson<AnalysisReport[]>(ANALYSES_FILE, []);
  const idx = all.findIndex((a) => a.id === report.id);
  if (idx >= 0) all[idx] = report;
  else all.unshift(report);
  writeJson(ANALYSES_FILE, all.slice(0, 100));
}

export function getAnalysis(id: string): AnalysisReport | undefined {
  return jobs.get(id) ?? readJson<AnalysisReport[]>(ANALYSES_FILE, []).find((a) => a.id === id);
}

export function listHistory(): AnalysisReport[] {
  return readJson<AnalysisReport[]>(ANALYSES_FILE, []).filter((a) => a.status === "done");
}

export function startAnalysis(address: string): AnalysisReport {
  const err = validateTokenAddress(address);
  if (err) throw new ApiError(400, err);
  const report: AnalysisReport = {
    id: randomUUID(),
    address: address.trim(),
    status: "pending",
    createdAt: new Date().toISOString(),
    dataSource: coingecko.dataSource,
  };
  jobs.set(report.id, report);
  persist(report);
  runAnalysis(report).catch((e) => {
    report.status = "failed";
    report.error = e instanceof Error ? e.message : "Analysis failed.";
    persist(report);
  });
  return report;
}

async function runAnalysis(report: AnalysisReport): Promise<void> {
  const address = report.address;
  const mintCheck = await checkMint(address);
  if (mintCheck.exists && !mintCheck.isMint) {
    throw new ApiError(400, "This address exists on Solana but it is not a token mint. It looks like a wallet address. Paste a token mint address, not a wallet address.");
  }
  const [token, info, topHolders] = await Promise.all([
    coingecko.getToken(address),
    coingecko.getTokenInfo(address),
    coingecko.getTopHolders(address),
  ]);
  if (!token.name && token.priceUsd == null && token.marketCapUsd == null) {
    throw new Error("CoinGecko returned no market data for this token. It may be too new, have no pools, or the address may be wrong.");
  }

  let ohlcv: AnalysisReport["ohlcv"] = [];
  let drawdown: number | null = null;
  if (token.topPoolAddress) {
    try {
      const series = await coingecko.getOhlcv(token.topPoolAddress);
      ohlcv = series.points;
      // The OHLCV series is the pool's base price in quote terms. Only use
      // it as this token's drawdown when the token is one side of the pool.
      const involvesToken = series.baseAddress === address || series.quoteAddress === address;
      if (involvesToken && ohlcv.length > 0) {
        const high = Math.max(...ohlcv.map((p) => p.high));
        const low = Math.min(...ohlcv.map((p) => p.low));
        drawdown = high > 0 ? ((high - low) / high) * 100 : 0;
      }
    } catch {
      ohlcv = [];
    }
  }

  // CoinGecko info is the primary source for authorities; Solana RPC is the second check.
  const mintLive = info?.mintAuthorityLive ?? mintCheck.mintAuthorityLive;
  const freezeLive = info?.freezeAuthorityLive ?? mintCheck.freezeAuthorityLive;
  const verified = mintLive === false && freezeLive === false;

  let priceChange24hPct = token.priceChange24hPct;
  if (priceChange24hPct == null) {
    try {
      const price = await coingecko.getTokenPrice(address);
      priceChange24hPct = price.change24hPct;
    } catch {
      priceChange24hPct = null;
    }
  }

  const top10Share =
    topHolders && topHolders.length > 0
      ? topHolders.slice(0, 10).reduce((s, h) => s + h.sharePct, 0)
      : info?.top10SharePct ?? null;

  const poolAgeDays = token.poolCreatedAt
    ? (Date.now() - new Date(token.poolCreatedAt).getTime()) / 86_400_000
    : null;

  const risk = computeRisk({
    liquidityUsd: token.liquidityUsd,
    marketCapUsd: token.marketCapUsd ?? token.fdvUsd,
    top10SharePct: top10Share,
    topHolderPct: topHolders && topHolders.length > 0 ? topHolders[0].sharePct : null,
    mintAuthorityLive: mintLive,
    freezeAuthorityLive: freezeLive,
    poolAgeDays,
    volume24hUsd: token.volume24hUsd,
    drawdown24hPct: drawdown,
    gtScore: info?.gtScore ?? null,
  });

  const memo = await writeMemo({
    name: token.name,
    symbol: token.symbol,
    priceUsd: token.priceUsd,
    priceChange24hPct,
    marketCapUsd: token.marketCapUsd ?? token.fdvUsd,
    volume24hUsd: token.volume24hUsd,
    liquidityUsd: token.liquidityUsd,
    top10SharePct: top10Share,
    risk,
    dataSource: report.dataSource,
  });

  report.status = "done";
  report.verified = verified;
  report.token = {
    name: token.name, symbol: token.symbol, imageUrl: token.imageUrl ?? info?.imageUrl ?? null, priceUsd: token.priceUsd,
    priceChange24hPct, marketCapUsd: token.marketCapUsd,
    fdvUsd: token.fdvUsd, volume24hUsd: token.volume24hUsd, liquidityUsd: token.liquidityUsd,
    holderCount: info?.holderCount ?? token.holderCount, topPoolAddress: token.topPoolAddress,
    topPoolDex: token.topPoolDex, poolAgeDays, buyCount24h: token.buyCount24h, sellCount24h: token.sellCount24h,
  };
  report.holders = topHolders ?? undefined;
  report.ohlcv = ohlcv;
  report.drawdown24hPct = drawdown;
  report.mintCheck = mintCheck;
  report.risk = risk;
  report.memo = memo;
  persist(report);
}

// ---- Watchlist (JSON file, no database) ----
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

export function listWatchlist(): WatchlistItem[] {
  return readJson<WatchlistItem[]>(WATCHLIST_FILE, []);
}

export async function addToWatchlist(address: string): Promise<WatchlistItem> {
  const err = validateTokenAddress(address);
  if (err) throw new ApiError(400, err);
  const list = listWatchlist();
  const existing = list.find((w) => w.address === address.trim());
  if (existing) return existing;
  let token: { name: string | null; symbol: string | null; imageUrl: string | null; priceUsd: number | null; priceChange24hPct: number | null; liquidityUsd: number | null } = { name: null, symbol: null, imageUrl: null, priceUsd: null, priceChange24hPct: null, liquidityUsd: null };
  try {
    const t = await coingecko.getToken(address.trim());
    token = { name: t.name, symbol: t.symbol, imageUrl: t.imageUrl, priceUsd: t.priceUsd, priceChange24hPct: t.priceChange24hPct, liquidityUsd: t.liquidityUsd };
  } catch {
    // Watchlist entry is still saved; values fill in on the next refresh.
  }
  const item: WatchlistItem = { id: randomUUID(), address: address.trim(), ...token, riskScore: null, riskBand: null, addedAt: new Date().toISOString() };
  list.unshift(item);
  writeJson(WATCHLIST_FILE, list);
  return item;
}

export function removeFromWatchlist(id: string): boolean {
  const list = listWatchlist();
  const next = list.filter((w) => w.id !== id);
  if (next.length === list.length) return false;
  writeJson(WATCHLIST_FILE, next);
  return true;
}
