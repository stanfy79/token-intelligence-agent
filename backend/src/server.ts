import { app } from "./app";
import { env } from "./config/env";

app.listen(env.port, () => {
  console.log(`AI Token Intelligence backend on http://localhost:${env.port}`);
  console.log(`Data source: ${env.hasCoingeckoKey ? "CoinGecko Analyst (key configured)" : "public GeckoTerminal (no CoinGecko key) - claim an Analyst key by Dec 12"}`);
  console.log(`LLM memo: ${env.llmApiKey ? "LLM enabled" : "rule-based memo (no LLM key)"}`);
});
