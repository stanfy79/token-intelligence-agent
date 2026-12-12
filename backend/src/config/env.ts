import dotenv from "dotenv";
dotenv.config();

export const env = {
  port: Number(process.env.PORT || 3001),
  frontendUrl: process.env.FRONTEND_URL || "http://localhost:5173",
  coingeckoApiKey: process.env.COINGECKO_API_KEY || "",
  llmApiKey: process.env.LLM_API_KEY || "",
  llmBaseUrl: (process.env.LLM_BASE_URL || "https://generativelanguage.googleapis.com/v1beta/openai").replace(/\/$/, ""),
  llmModel: process.env.LLM_MODEL || "gemini-3.6-flash",
  solanaRpcUrl: process.env.SOLANA_RPC_URL || "https://api.mainnet-beta.solana.com",
  /** True when a CoinGecko key is configured (Pro/Analyst access). */
  get hasCoingeckoKey() {
    return this.coingeckoApiKey.length > 0;
  },
};
