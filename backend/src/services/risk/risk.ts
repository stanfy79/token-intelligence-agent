/**
 * Deterministic risk engine.
 * Score starts at 100 and only goes down. Every rule shows the exact
 * number behind it. The LLM never sets this score.
 *
 * Bands: 70-100 Safe, 40-69 Caution, 0-39 Danger.
 */
export interface RiskInputs {
  /** Total USD liquidity across the top pools (null when unknown). */
  liquidityUsd: number | null;
  /** Market cap in USD (falls back to FDV when market cap is missing). */
  marketCapUsd: number | null;
  /** Share of total supply held by the top 10 holders, 0-100 (null unknown). */
  top10SharePct: number | null;
  /** Largest single holder share, 0-100 (null unknown). */
  topHolderPct: number | null;
  /** True when the mint authority is still live (more tokens can be minted). */
  mintAuthorityLive: boolean | null;
  /** True when the freeze authority is still live (transfers can be frozen). */
  freezeAuthorityLive: boolean | null;
  /** Age of the oldest top pool, in days (null unknown). */
  poolAgeDays: number | null;
  /** 24h trading volume in USD (null unknown). */
  volume24hUsd: number | null;
  /** 24h high-to-low drawdown in percent, 0-100 (null unknown). */
  drawdown24hPct: number | null;
  /** GT score from CoinGecko (0-100, null unknown). */
  gtScore: number | null;
}

export interface RiskRule {
  id: string;
  label: string;
  /** The exact number behind the rule, as a human-readable string. */
  value: string;
  pointsDeducted: number;
  severity: "info" | "warning" | "danger";
  detail: string;
}

export interface RiskResult {
  score: number;
  band: "Safe" | "Caution" | "Danger";
  rules: RiskRule[];
  /** Rules that could not be checked because the data was unavailable. */
  missingData: string[];
}

export function bandForScore(score: number): RiskResult["band"] {
  if (score >= 70) return "Safe";
  if (score >= 40) return "Caution";
  return "Danger";
}

const fmtUsd = (n: number) =>
  n >= 1_000_000 ? `$${(n / 1_000_000).toFixed(2)}M` : n >= 1_000 ? `$${(n / 1_000).toFixed(1)}k` : `$${n.toFixed(0)}`;
const fmtPct = (n: number) => `${n.toFixed(1)}%`;

export function computeRisk(input: RiskInputs): RiskResult {
  const rules: RiskRule[] = [];
  const missingData: string[] = [];
  let score = 100;

  const deduct = (rule: RiskRule) => {
    score -= rule.pointsDeducted;
    rules.push(rule);
  };

  // 1. Liquidity vs market cap
  if (input.liquidityUsd != null && input.marketCapUsd != null && input.marketCapUsd > 0) {
    const ratio = input.liquidityUsd / input.marketCapUsd;
    const pct = ratio * 100;
    if (ratio < 0.02) {
      deduct({ id: "liquidity-ratio", label: "Liquidity vs market cap", value: `${fmtPct(pct)} (${fmtUsd(input.liquidityUsd)} / ${fmtUsd(input.marketCapUsd)})`, pointsDeducted: 25, severity: "danger", detail: "Liquidity is very thin compared with market cap, so a large sell can move the price a lot." });
    } else if (ratio < 0.05) {
      deduct({ id: "liquidity-ratio", label: "Liquidity vs market cap", value: `${fmtPct(pct)} (${fmtUsd(input.liquidityUsd)} / ${fmtUsd(input.marketCapUsd)})`, pointsDeducted: 12, severity: "warning", detail: "Liquidity is low compared with market cap." });
    } else {
      rules.push({ id: "liquidity-ratio", label: "Liquidity vs market cap", value: `${fmtPct(pct)} (${fmtUsd(input.liquidityUsd)} / ${fmtUsd(input.marketCapUsd)})`, pointsDeducted: 0, severity: "info", detail: "Liquidity looks reasonable compared with market cap." });
    }
  } else {
    missingData.push("liquidity vs market cap");
  }

  // 2. Top 10 holder concentration
  if (input.top10SharePct != null) {
    if (input.top10SharePct >= 70) {
      deduct({ id: "top10-share", label: "Top 10 holders share", value: fmtPct(input.top10SharePct), pointsDeducted: 25, severity: "danger", detail: "A few wallets control most of the supply." });
    } else if (input.top10SharePct >= 50) {
      deduct({ id: "top10-share", label: "Top 10 holders share", value: fmtPct(input.top10SharePct), pointsDeducted: 15, severity: "warning", detail: "Ownership is concentrated in the top 10 holders." });
    } else if (input.top10SharePct >= 30) {
      deduct({ id: "top10-share", label: "Top 10 holders share", value: fmtPct(input.top10SharePct), pointsDeducted: 5, severity: "warning", detail: "Ownership is moderately concentrated." });
    } else {
      rules.push({ id: "top10-share", label: "Top 10 holders share", value: fmtPct(input.top10SharePct), pointsDeducted: 0, severity: "info", detail: "Ownership is spread out across holders." });
    }
  } else {
    missingData.push("top 10 holder share");
  }

  // 3. Largest single holder
  if (input.topHolderPct != null && input.topHolderPct >= 20) {
    deduct({ id: "top-holder", label: "Largest single holder", value: fmtPct(input.topHolderPct), pointsDeducted: 10, severity: "danger", detail: "One wallet alone holds a large share and could sell it at once." });
  } else if (input.topHolderPct != null) {
    rules.push({ id: "top-holder", label: "Largest single holder", value: fmtPct(input.topHolderPct), pointsDeducted: 0, severity: "info", detail: "No single wallet dominates." });
  }

  // 4. Mint authority
  if (input.mintAuthorityLive === true) {
    deduct({ id: "mint-authority", label: "Mint authority", value: "Live", pointsDeducted: 15, severity: "danger", detail: "New tokens can still be minted, which can dilute holders." });
  } else if (input.mintAuthorityLive === false) {
    rules.push({ id: "mint-authority", label: "Mint authority", value: "Revoked", pointsDeducted: 0, severity: "info", detail: "Minting is permanently disabled, no new tokens can be created." });
  } else {
    missingData.push("mint authority");
  }

  // 5. Freeze authority
  if (input.freezeAuthorityLive === true) {
    deduct({ id: "freeze-authority", label: "Freeze authority", value: "Live", pointsDeducted: 10, severity: "warning", detail: "Transfers can still be frozen by the authority, a centralisation risk." });
  } else if (input.freezeAuthorityLive === false) {
    rules.push({ id: "freeze-authority", label: "Freeze authority", value: "Revoked", pointsDeducted: 0, severity: "info", detail: "Nobody can freeze transfers." });
  } else {
    missingData.push("freeze authority");
  }

  // 6. Pool age
  if (input.poolAgeDays != null) {
    if (input.poolAgeDays < 7) {
      deduct({ id: "pool-age", label: "Pool age", value: `${input.poolAgeDays.toFixed(1)} days`, pointsDeducted: 10, severity: "warning", detail: "The main pool is less than a week old, so there is little track record." });
    } else if (input.poolAgeDays < 30) {
      deduct({ id: "pool-age", label: "Pool age", value: `${input.poolAgeDays.toFixed(1)} days`, pointsDeducted: 4, severity: "warning", detail: "The main pool is less than a month old." });
    } else {
      rules.push({ id: "pool-age", label: "Pool age", value: `${input.poolAgeDays.toFixed(1)} days`, pointsDeducted: 0, severity: "info", detail: "The main pool has been trading for a while." });
    }
  } else {
    missingData.push("pool age");
  }

  // 7. Volume vs liquidity (thin trading)
  if (input.volume24hUsd != null && input.liquidityUsd != null && input.liquidityUsd > 0) {
    const ratio = input.volume24hUsd / input.liquidityUsd;
    if (ratio < 0.05) {
      deduct({ id: "volume-liquidity", label: "24h volume vs liquidity", value: `${fmtPct(ratio * 100)} (${fmtUsd(input.volume24hUsd)} / ${fmtUsd(input.liquidityUsd)})`, pointsDeducted: 8, severity: "warning", detail: "Trading is very thin compared with the liquidity in the pool." });
    } else {
      rules.push({ id: "volume-liquidity", label: "24h volume vs liquidity", value: `${fmtPct(ratio * 100)} (${fmtUsd(input.volume24hUsd)} / ${fmtUsd(input.liquidityUsd)})`, pointsDeducted: 0, severity: "info", detail: "Trading activity looks healthy compared with liquidity." });
    }
  } else {
    missingData.push("volume vs liquidity");
  }

  // 8. 24h drawdown
  if (input.drawdown24hPct != null) {
    if (input.drawdown24hPct >= 50) {
      deduct({ id: "drawdown", label: "Top pool 24h drawdown", value: fmtPct(input.drawdown24hPct), pointsDeducted: 12, severity: "danger", detail: "The top pool price crashed sharply from its 24h high." });
    } else if (input.drawdown24hPct >= 25) {
      deduct({ id: "drawdown", label: "Top pool 24h drawdown", value: fmtPct(input.drawdown24hPct), pointsDeducted: 6, severity: "warning", detail: "The top pool price fell a lot from its 24h high." });
    } else {
      rules.push({ id: "drawdown", label: "Top pool 24h drawdown", value: fmtPct(input.drawdown24hPct), pointsDeducted: 0, severity: "info", detail: "No sharp crash in the top pool in the last 24 hours." });
    }
  } else {
    missingData.push("24h drawdown");
  }

  // 9. CoinGecko GT score (small weight, informational)
  if (input.gtScore != null && input.gtScore < 30) {
    deduct({ id: "gt-score", label: "CoinGecko GT score", value: `${input.gtScore.toFixed(0)} / 100`, pointsDeducted: 5, severity: "warning", detail: "CoinGecko rates this token low on its trust score." });
  } else if (input.gtScore != null) {
    rules.push({ id: "gt-score", label: "CoinGecko GT score", value: `${input.gtScore.toFixed(0)} / 100`, pointsDeducted: 0, severity: "info", detail: "CoinGecko trust score is not a concern." });
  }

  score = Math.max(0, Math.min(100, Math.round(score)));
  return { score, band: bandForScore(score), rules, missingData };
}
