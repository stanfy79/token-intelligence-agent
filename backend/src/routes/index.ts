import { Router, Request, Response, NextFunction } from "express";
import { coingecko } from "../services/coingecko/coingecko.client";
import { checkMint, validateTokenAddress } from "../services/solana/solana.client";
import {
  addToWatchlist, getAnalysis, listHistory, listWatchlist,
  removeFromWatchlist, startAnalysis,
} from "../services/analysis.service";
import { ApiError } from "../utils/errors";
import { env } from "../config/env";

export const router = Router();

const asyncHandler = (fn: (req: Request, res: Response) => Promise<void>) => (req: Request, res: Response, next: NextFunction) => {
  fn(req, res).catch(next);
};

router.get("/health", (_req, res) => {
  res.json({
    ok: true,
    dataSource: coingecko.dataSource,
    coingeckoKeyConfigured: env.hasCoingeckoKey,
    llmConfigured: env.llmApiKey.length > 0,
  });
});

router.get("/tokens/:address", asyncHandler(async (req, res) => {
  const address = String(req.params.address);
  const err = validateTokenAddress(address);
  if (err) throw new ApiError(400, err);
  const mint = await checkMint(address);
  if (mint.exists && !mint.isMint) {
    throw new ApiError(400, "This address exists on Solana but it is not a token mint. It looks like a wallet address. Paste a token mint address, not a wallet address.");
  }
  const info = await coingecko.getTokenInfo(address);
  const mintLive = info?.mintAuthorityLive ?? mint.mintAuthorityLive;
  const freezeLive = info?.freezeAuthorityLive ?? mint.freezeAuthorityLive;
  const verified = mintLive === false && freezeLive === false;
  const [token, price] = await Promise.all([
    coingecko.getToken(address),
    coingecko.getTokenPrice(address),
  ]);
  res.json({ dataSource: coingecko.dataSource, verified, token: { ...token, priceUsd: price.priceUsd ?? token.priceUsd, priceChange24hPct: price.change24hPct ?? token.priceChange24hPct }, mint });
}));

router.get("/tokens/:address/chart", asyncHandler(async (req, res) => {
  const address = String(req.params.address);
  const requestedRange = String(req.query.range ?? "24H");
  if (requestedRange !== "24H" && requestedRange !== "7D" && requestedRange !== "30D") {
    throw new ApiError(400, "Chart range must be 24H, 7D, or 30D.");
  }
  const range = requestedRange;
  const err = validateTokenAddress(address);
  if (err) throw new ApiError(400, err);
  const mint = await checkMint(address);
  if (mint.exists && !mint.isMint) {
    throw new ApiError(400, "This address exists on Solana but it is not a token mint. It looks like a wallet address. Paste a token mint address, not a wallet address.");
  }
  const token = await coingecko.getToken(address);
  if (!token.topPoolAddress) throw new ApiError(404, "No pool found for this token, so no chart is available.");
  const series = await coingecko.getOhlcv(token.topPoolAddress, range);
  res.json({ dataSource: coingecko.dataSource, poolAddress: token.topPoolAddress, points: series.points, baseAddress: series.baseAddress, quoteAddress: series.quoteAddress });
}));

router.post("/analysis", (req, res) => {
  const address = String(req.body?.address ?? "");
  const report = startAnalysis(address);
  res.status(202).json({ id: report.id, address: report.address, status: report.status, dataSource: report.dataSource });
});

router.get("/analysis/history", (_req, res) => {
  res.json(listHistory());
});

router.get("/analysis/:id", (req, res) => {
  const report = getAnalysis(req.params.id);
  if (!report) throw new ApiError(404, "Analysis not found.");
  res.json(report);
});

router.get("/watchlist", (_req, res) => {
  res.json(listWatchlist());
});

router.post("/watchlist", asyncHandler(async (req, res) => {
  const item = await addToWatchlist(String(req.body?.address ?? ""));
  res.status(201).json(item);
}));

router.delete("/watchlist/:id", (req, res) => {
  if (!removeFromWatchlist(req.params.id)) throw new ApiError(404, "Watchlist item not found.");
  res.status(204).send();
});
