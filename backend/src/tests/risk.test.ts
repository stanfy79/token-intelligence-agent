import { describe, it, expect } from "vitest";
import { computeRisk, bandForScore } from "../services/risk/risk";

const healthy = {
  liquidityUsd: 5_000_000,
  marketCapUsd: 50_000_000,
  top10SharePct: 15,
  topHolderPct: 4,
  mintAuthorityLive: false,
  freezeAuthorityLive: false,
  poolAgeDays: 400,
  volume24hUsd: 2_000_000,
  drawdown24hPct: 5,
  gtScore: 80,
};

describe("bandForScore", () => {
  it("maps scores to bands", () => {
    expect(bandForScore(100)).toBe("Safe");
    expect(bandForScore(70)).toBe("Safe");
    expect(bandForScore(69)).toBe("Caution");
    expect(bandForScore(40)).toBe("Caution");
    expect(bandForScore(39)).toBe("Danger");
    expect(bandForScore(0)).toBe("Danger");
  });
});

describe("computeRisk", () => {
  it("scores a healthy token high", () => {
    const r = computeRisk(healthy);
    expect(r.score).toBe(100);
    expect(r.band).toBe("Safe");
    expect(r.missingData).toEqual([]);
  });

  it("penalises thin liquidity vs market cap", () => {
    const r = computeRisk({ ...healthy, liquidityUsd: 50_000, marketCapUsd: 10_000_000 });
    expect(r.score).toBe(75); // -25 for <2% liquidity ratio
    expect(r.rules.find((x) => x.id === "liquidity-ratio")?.severity).toBe("danger");
  });

  it("penalises concentrated top 10 holders", () => {
    const r = computeRisk({ ...healthy, top10SharePct: 80 });
    expect(r.score).toBe(75); // -25
    expect(r.rules.find((x) => x.id === "top10-share")?.value).toBe("80.0%");
  });

  it("penalises live mint and freeze authority", () => {
    const r = computeRisk({ ...healthy, mintAuthorityLive: true, freezeAuthorityLive: true });
    expect(r.score).toBe(75); // -15 mint, -10 freeze
  });

  it("penalises a brand-new pool and a sharp drawdown", () => {
    const r = computeRisk({ ...healthy, poolAgeDays: 2, drawdown24hPct: 60 });
    expect(r.score).toBe(78); // -10 pool age, -12 drawdown
  });

  it("clamps the score at 0 and reports missing data", () => {
    const r = computeRisk({
      liquidityUsd: null, marketCapUsd: null, top10SharePct: null, topHolderPct: null,
      mintAuthorityLive: null, freezeAuthorityLive: null, poolAgeDays: null,
      volume24hUsd: null, drawdown24hPct: null, gtScore: null,
    });
    expect(r.score).toBe(100);
    expect(r.missingData.length).toBeGreaterThan(0);
    expect(r.missingData).toContain("top 10 holder share");
  });

  it("every rule shows its number", () => {
    const r = computeRisk({ ...healthy, top10SharePct: 55 });
    const rule = r.rules.find((x) => x.id === "top10-share");
    expect(rule?.value).toContain("55.0%");
    expect(rule?.pointsDeducted).toBe(15);
  });
});
