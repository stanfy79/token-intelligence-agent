import { env } from "../../config/env";
import type { RiskResult } from "../risk/risk";

export interface MemoInput {
  name: string | null;
  symbol: string | null;
  priceUsd: number | null;
  priceChange24hPct: number | null;
  marketCapUsd: number | null;
  volume24hUsd: number | null;
  liquidityUsd: number | null;
  top10SharePct: number | null;
  risk: RiskResult;
  dataSource: string;
}

const fmtUsd = (n: number | null) =>
  n == null ? "unknown" : n >= 1_000_000 ? `$${(n / 1_000_000).toFixed(2)}M` : n >= 1_000 ? `$${(n / 1_000).toFixed(1)}k` : `$${n.toFixed(2)}`;

/** Deterministic memo built only from fetched numbers. Used when no LLM key is set. */
export function ruleBasedMemo(input: MemoInput): { findings: string[]; conclusion: string; source: "rule-based" } {
  const findings = input.risk.rules
    .filter((r) => r.pointsDeducted > 0)
    .map((r) => `${r.label}: ${r.value}. ${r.detail}`);
  if (findings.length === 0) {
    findings.push("No major risk flags fired. Price, liquidity, holders, and security checks all look reasonable on the data we could fetch.");
  }
  const r = input.risk;
  const conclusion =
    r.band === "Safe"
      ? `Overall risk looks low (${r.score}/100). The token shows no major red flags in the checks above, but this is not financial advice. Keep watching liquidity and holder moves before trading.`
      : r.band === "Caution"
        ? `Overall risk is moderate (${r.score}/100). The token shows some activity, but the flags above create real risk. Investigate further before trading.`
        : `Overall risk is high (${r.score}/100). Several flags fired at once. Do not trade this token without a much deeper check.`;
  return { findings, conclusion, source: "rule-based" };
}

/** LLM memo. The model only interprets the numbers below; it never invents metrics and never sets the score. */
export async function llmMemo(input: MemoInput): Promise<{ findings: string[]; conclusion: string; source: "rule-based" | "llm" }> {
  const facts = [
    `Token: ${input.name ?? "unknown"} (${input.symbol ?? "unknown"})`,
    `Price: ${input.priceUsd == null ? "unknown" : `$${input.priceUsd}`} (${input.priceChange24hPct == null ? "unknown" : `${input.priceChange24hPct.toFixed(1)}% in 24h`})`,
    `Market cap: ${fmtUsd(input.marketCapUsd)}`,
    `24h volume: ${fmtUsd(input.volume24hUsd)}`,
    `Liquidity: ${fmtUsd(input.liquidityUsd)}`,
    `Top 10 holders: ${input.top10SharePct == null ? "unknown" : `${input.top10SharePct.toFixed(1)}% of supply`}`,
    `Risk score (already calculated, do not change it): ${input.risk.score}/100, band ${input.risk.band}`,
    ...input.risk.rules.map((r) => `Rule: ${r.label} = ${r.value}, deducted ${r.pointsDeducted} points. ${r.detail}`),
  ].join("\n");
  const res = await fetch(`${env.llmBaseUrl}/chat/completions`, {
    method: "POST",
    headers: { "content-type": "application/json", authorization: `Bearer ${env.llmApiKey}` },
    signal: AbortSignal.timeout(12_000),
    body: JSON.stringify({
      model: env.llmModel,
      temperature: 0.2,
      messages: [
        { role: "system", content: "You are a crypto research assistant. Write plain-English findings using ONLY the numbers given. Never invent a price, percentage, holder, or fact that is not in the input. Never change the risk score. Reply with JSON: {\"findings\": [\"...\"], \"conclusion\": \"...\"}. Keep findings short, one per risk rule that fired, plus one on momentum." },
        { role: "user", content: facts },
      ],
    }),
  });
  if (!res.ok) throw new Error(`LLM request failed: HTTP ${res.status}`);
  const json = (await res.json()) as any;
  const rawContent = json?.choices?.[0]?.message?.content ?? "";
  const text = (typeof rawContent === "string" ? rawContent : Array.isArray(rawContent) ? rawContent.map((p: any) => p?.text ?? "").join("") : "")
    .trim()
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/i, "")
    .trim();
  try {
    const parsed = JSON.parse(text);
    if (Array.isArray(parsed.findings) && typeof parsed.conclusion === "string") {
      return { findings: parsed.findings.slice(0, 8), conclusion: parsed.conclusion, source: "llm" };
    }
  } catch {
    // fall through to the rule-based memo below
  }
  return ruleBasedMemo(input);
}

export async function writeMemo(input: MemoInput) {
  if (env.llmApiKey) {
    try {
      return await llmMemo(input);
    } catch {
      return ruleBasedMemo(input);
    }
  }
  return ruleBasedMemo(input);
}
