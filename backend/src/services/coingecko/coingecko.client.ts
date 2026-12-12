import { env } from "../../config/env";
import { Cache } from "../../utils/cache";
import { UpstreamError } from "../../utils/errors";

/**
 * CoinGecko onchain client.
 * - With COINGECKO_API_KEY: Pro API (pro-api.coingecko.com), Analyst plan
 *   endpoints including /info and /top_holders.
 * - Without a key: public GeckoTerminal (api.geckoterminal.com, no key)
 *   for token + pool data. /info and /top_holders are unavailable and
 *   return null, and the caller must label the source as public.
 */
export type DataSource = "coingecko-analyst" | "public-geckoterminal";
export type OhlcvRange = "24H" | "7D" | "30D";

export interface TokenCore {
  name: string | null;
  symbol: string | null;
  imageUrl: string | null;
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
}

export interface TokenInfo {
  imageUrl: string | null;
  gtScore: number | null;
  mintAuthorityLive: boolean | null;
  freezeAuthorityLive: boolean | null;
  honeypot: boolean | null;
  top10SharePct: number | null;
  developerHoldingPct: number | null;
  holderCount: number | null;
}

export interface TopHolder {
  address: string;
  sharePct: number;
  balanceUsd: number | null;
}

export interface OhlcvPoint {
  time: number;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

const cache = new Cache<unknown>();

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function fetchJson(url: string, headers: Record<string, string>, label: string): Promise<any> {
  // The public GeckoTerminal endpoint intermittently answers 404/429 even
  // for valid pools, so retry transient failures before giving up. A retry
  // also gets a cache-busting query param: Cloudflare once cached a 404
  // for an OHLCV URL, and retries must not keep hitting that cached entry.
  let lastStatus = 0;
  for (let attempt = 0; attempt < 3; attempt++) {
    const requestUrl = attempt === 0 ? url : `${url}&_cb=${Date.now()}`;
    let res: Response;
    try {
      res = await fetch(requestUrl, { headers, signal: AbortSignal.timeout(10_000) });
    } catch (error) {
      console.error(`[coingecko] ${label} request failed (attempt ${attempt + 1}/3):`, error);
      if (attempt < 2) {
        await sleep(1000 * (attempt + 1));
        continue;
      }
      throw new UpstreamError(`CoinGecko request timed out or failed (${label}).`, 502);
    }
    lastStatus = res.status;
    if (res.ok) return res.json();
    if (res.status === 401 || res.status === 403) {
      throw new UpstreamError("CoinGecko rejected the API key. Check COINGECKO_API_KEY.", 502);
    }
    console.error(`[coingecko] ${label} ${res.status} ${url} (attempt ${attempt + 1}/3)`);
    if (attempt < 2) await sleep(1000 * (attempt + 1));
  }
  if (lastStatus === 429) throw new UpstreamError("CoinGecko rate limit reached. Please wait a minute and try again.", 429);
  if (lastStatus === 404) throw new UpstreamError("Token not found on CoinGecko for this address.", 404);
  throw new UpstreamError(`CoinGecko request failed (${label}): HTTP ${lastStatus}`, 502);
}

function cached<T>(key: string, ttlMs: number, fn: () => Promise<T>): Promise<T> {
  const hit = cache.get(key) as T | undefined;
  if (hit !== undefined) return Promise.resolve(hit);
  return fn().then((v) => {
    cache.set(key, v, ttlMs);
    return v;
  });
}

// GeckoTerminal returns numbers as strings ("61.21..."), Pro returns numbers.
const num = (v: unknown): number | null => {
  if (typeof v === "number" && Number.isFinite(v)) return v;
  if (typeof v === "string" && v.trim() !== "") {
    const n = Number(v);
    return Number.isFinite(n) ? n : null;
  }
  return null;
};
const str = (v: unknown): string | null => (typeof v === "string" ? v : null);
const imgUrl = (v: unknown): string | null => {
  if (typeof v !== "string") return null;
  const trimmed = v.trim();
  if (!trimmed || trimmed === "missing.png" || !/^https?:\/\//i.test(trimmed)) return null;
  return trimmed;
};

export function parseProToken(data: any): TokenCore {
  const a = data?.data?.attributes ?? {};
  const pools = Array.isArray(data?.included) ? data.included : [];
  const topPool = pools[0]?.attributes ?? null;
  const tokenChange = num(a.price_change_percentage?.h24);
  const poolChange = topPool ? num(topPool.price_change_percentage?.h24) : null;
  return {
    name: str(a.name),
    symbol: str(a.symbol),
    imageUrl: imgUrl(a.image_url ?? a.image?.large ?? a.image?.small ?? a.image?.thumb),
    priceUsd: num(a.token_prices?.[Object.keys(a.token_prices ?? {})[0] ?? ""]) ?? num(a.price_usd),
    priceChange24hPct: tokenChange ?? poolChange,
    marketCapUsd: num(a.market_cap_usd),
    fdvUsd: num(a.fdv_usd),
    volume24hUsd: num(a.volume_usd?.h24),
    liquidityUsd: num(a.total_reserve_in_usd),
    holderCount: num(a.holders_count),
    topPoolAddress: topPool ? str(topPool.pool_address ?? topPool.address) : null,
    topPoolDex: topPool ? str(topPool.dex_id) : null,
    poolCreatedAt: topPool ? str(topPool.pool_created_at) : null,
    buyCount24h: topPool ? num(topPool.transactions?.h24?.buys) : null,
    sellCount24h: topPool ? num(topPool.transactions?.h24?.sells) : null,
  };
}

export function parsePublicToken(data: any): TokenCore {
  const a = data?.data?.attributes ?? {};
  const rel = Array.isArray(data?.data?.relationships?.top_pools?.data) ? data.data.relationships.top_pools.data : [];
  const poolId = rel[0]?.id ?? null;
  const included = Array.isArray(data?.included) ? data.included : [];
  const poolEntry = included.find((p: any) => p.id === poolId) ?? null;
  const pool = poolEntry?.attributes ?? null;
  const dexId = poolEntry?.relationships?.dex?.data?.id ?? null;
  return {
    name: str(a.name),
    symbol: str(a.symbol),
    imageUrl: imgUrl(a.image_url ?? a.image?.large ?? a.image?.small ?? a.image?.thumb),
    priceUsd: num(a.price_usd),
    // The token object has no 24h change on the public endpoint; the top pool does.
    priceChange24hPct: pool ? num(pool.price_change_percentage?.h24) : null,
    marketCapUsd: num(a.market_cap_usd),
    fdvUsd: num(a.fdv_usd),
    volume24hUsd: num(a.volume_usd?.h24) ?? (pool ? num(pool.volume_usd?.h24) : null),
    // total_reserve_in_usd is unreliable on the public endpoint (absurd sums);
    // the top pool reserve is the honest liquidity figure.
    liquidityUsd: pool ? num(pool.reserve_in_usd) : null,
    holderCount: null,
    topPoolAddress: pool ? str(pool.address) : null,
    topPoolDex: dexId,
    poolCreatedAt: pool ? str(pool.pool_created_at) : null,
    buyCount24h: pool ? num(pool.transactions?.h24?.buys) : null,
    sellCount24h: pool ? num(pool.transactions?.h24?.sells) : null,
  };
}

export function parseTopHolders(json: any): TopHolder[] {
  // CoinGecko Pro returns { data: { attributes: { holders: [...] } } }; guard non-arrays.
  const raw = json?.data?.attributes?.holders ?? json?.data;
  const list = Array.isArray(raw) ? raw : [];
  return list.map((h: any) => {
    const item = h?.attributes ?? h ?? {};
    return {
      address: str(item.address) ?? "",
      sharePct: num(item.percentage) ?? 0,
      balanceUsd: num(item.value ?? item.balance_usd),
    };
  });
}

export function parseOhlcvPoints(rawRows: unknown): OhlcvPoint[] {
  const rows = Array.isArray(rawRows) ? rawRows : [];
  const byTime = new Map<number, OhlcvPoint>();
  for (const r of rows) {
    if (!Array.isArray(r) || r.length < 6) continue;
    const t = Number(r[0]);
    if (!Number.isFinite(t)) continue;
    const time = t * 1000;
    byTime.set(time, {
      time,
      open: Number(r[1]),
      high: Number(r[2]),
      low: Number(r[3]),
      close: Number(r[4]),
      volume: Number(r[5]),
    });
  }
  return [...byTime.values()].sort((a, b) => a.time - b.time);
}

export const coingecko = {
  get dataSource(): DataSource {
    return env.hasCoingeckoKey ? "coingecko-analyst" : "public-geckoterminal";
  },

  async getToken(address: string): Promise<TokenCore> {
    return cached(`token:${address}`, 60_000, async () => {
      if (env.hasCoingeckoKey) {
        const url = `https://pro-api.coingecko.com/api/v3/onchain/networks/solana/tokens/${address}?include=top_pools`;
        const json = await fetchJson(url, { "x-cg-pro-api-key": env.coingeckoApiKey }, "token");
        return parseProToken(json);
      }
      const url = `https://api.geckoterminal.com/api/v2/networks/solana/tokens/${address}?include=top_pools`;
      const json = await fetchJson(url, {}, "token (public)");
      return parsePublicToken(json);
    });
  },

  async getTokenInfo(address: string): Promise<TokenInfo | null> {
    if (!env.hasCoingeckoKey) return null;
    return cached(`info:${address}`, 300_000, async () => {
      const url = `https://pro-api.coingecko.com/api/v3/onchain/networks/solana/tokens/${address}/info`;
      const json = await fetchJson(url, { "x-cg-pro-api-key": env.coingeckoApiKey }, "info");
      const a = json?.data?.attributes ?? {};
      const dist = a.holder_distribution ?? a.top_holders ?? {};
      const top10 = Array.isArray(dist?.top_10) ? dist.top_10 : null;
      const top10Share = top10
        ? top10.reduce((s: number, h: any) => s + (num(h.percentage) ?? 0), 0)
        : num(a.top_10_holders_percentage) ?? num(a.holders_distribution_top_10_percentage);
      return {
        imageUrl: imgUrl(a.image_url ?? a.image?.large ?? a.image?.small ?? a.image?.thumb),
        gtScore: num(a.gt_score),
        mintAuthorityLive: typeof a.mint_authority === "string" ? a.mint_authority !== "" : typeof a.mint_authority === "boolean" ? a.mint_authority : null,
        freezeAuthorityLive: typeof a.freeze_authority === "string" ? a.freeze_authority !== "" : typeof a.freeze_authority === "boolean" ? a.freeze_authority : null,
        honeypot: typeof a.honeypot === "boolean" ? a.honeypot : null,
        top10SharePct: top10Share,
        developerHoldingPct: num(a.developer_holding_percentage) ?? num(a.creator_holding_percentage),
        holderCount: num(a.holders_count),
      };
    });
  },

  async getTopHolders(address: string): Promise<TopHolder[] | null> {
    if (!env.hasCoingeckoKey) return null;
    return cached(`holders:${address}`, 300_000, async () => {
      const url = `https://pro-api.coingecko.com/api/v3/onchain/networks/solana/tokens/${address}/top_holders`;
      const json = await fetchJson(url, { "x-cg-pro-api-key": env.coingeckoApiKey }, "top_holders");
      return parseTopHolders(json);
    });
  },

  async getOhlcv(poolAddress: string, range: OhlcvRange = "24H"): Promise<{ points: OhlcvPoint[]; baseAddress: string | null; quoteAddress: string | null }> {
    return cached(`ohlcv:${poolAddress}:${range}`, 60_000, async () => {
      const base = env.hasCoingeckoKey
        ? "https://pro-api.coingecko.com/api/v3"
        : "https://api.geckoterminal.com/api/v2";
      const headers: Record<string, string> = env.hasCoingeckoKey ? { "x-cg-pro-api-key": env.coingeckoApiKey } : {};
      const limit = range === "24H" ? 24 : range === "7D" ? 168 : 720;
      const url = `${base}/onchain/networks/solana/pools/${poolAddress}/ohlcv/hour?aggregate=1&limit=${limit}`;
      const json = await fetchJson(url, headers, "ohlcv");
      const meta = json?.meta ?? {};
      const strip = (id: unknown) => (typeof id === "string" ? id.replace(/^solana_/, "") : null);
      return {
        points: parseOhlcvPoints(json?.data?.attributes?.ohlcv_list),
        baseAddress: strip(meta.base?.address),
        quoteAddress: strip(meta.quote?.address),
      };
    });
  },

  async getTokenPrice(address: string): Promise<{ priceUsd: number | null; change24hPct: number | null }> {
    return cached(`price:${address}`, 30_000, async () => {
      if (env.hasCoingeckoKey) {
        const url = `https://pro-api.coingecko.com/api/v3/onchain/simple/networks/solana/token_price/${address}?include_24hr_price_change=true`;
        const json = await fetchJson(url, { "x-cg-pro-api-key": env.coingeckoApiKey }, "token_price");
        const prices = json?.data?.attributes?.token_prices ?? json?.data?.attributes ?? {};
        const entry = prices?.[address] ?? (typeof prices === "object" ? Object.values(prices)[0] : null);
        const value = typeof entry === "object" && entry !== null ? entry as Record<string, unknown> : {};
        return {
          priceUsd: num(value.price_usd ?? value.usd ?? entry),
          change24hPct: num(
            value["24h_price_change_percentage"] ??
            value.price_change_percentage_24h ??
            value.usd_24h_change ??
            value.price_change_24h
          ),
        };
      }
      const token = await this.getToken(address);
      return { priceUsd: token.priceUsd, change24hPct: token.priceChange24hPct };
    });
  },
};
