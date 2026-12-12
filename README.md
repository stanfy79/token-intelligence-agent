# AI Token Intelligence Agent

AI Token Intelligence Agent turns a Solana token address into a full risk report in seconds. It pulls live price, liquidity, holders, and security data from CoinGecko, checks mint and freeze authority on Solana, scores the token from 0 to 100 with every rule explained, and writes a plain English AI memo on why it is Safe, Caution, or Danger.

Built for the CoinGecko x Superteam Long Tail Hackathon, AI Agents track.
Build window: Dec 1 to 15, 2026. Submissions close Dec 15, 2026, 23:59 UTC.

Live app: https://tiagent.vercel.app
Backend: https://token-intelligence-agent.onrender.com
Repo: https://github.com/stanfy79/token-intelligence-agent

## What it does

Paste a Solana token mint address and the agent investigates it:

- Price analysis: live price, 24h change, and price chart from CoinGecko OHLCV data
- Liquidity analysis: total liquidity, top pool, pool age, and liquidity vs market cap
- Holder analysis: top 10 holder share, largest holder, and holder distribution
- Security checks: mint authority, freeze authority, and CoinGecko GT score, cross-checked against the mint account read directly from Solana RPC
- Risk score: deterministic 0 to 100 score. Safe is 70 and above, Caution is 40 to 69, Danger is below 40. The score starts at 100 and subtracts fired rule deductions, and every rule shows the exact number behind it
- AI memo: plain English findings and conclusion, written only from the fetched numbers. The LLM never invents metrics and never sets the score
- Watchlist: save tokens and check them again later
- History: past analyses grouped by token, with a runs badge and older runs you can expand

If data is unavailable, the report says so. No fake data and no invented numbers.

Verified badge meaning: Verified means mint authority and freeze authority are both revoked onchain. It is not a CoinGecko listing badge.

## How CoinGecko API is used

All CoinGecko calls run server-side in `backend/`. The API key never reaches the browser. CoinGecko is the source of truth for market and pool data.

| Endpoint | Used for |
| --- | --- |
| `GET /onchain/networks/solana/tokens/{address}?include=top_pools` | Price, FDV, market cap, liquidity, 24h volume, top pools |
| `GET /onchain/networks/solana/tokens/{address}/info` | GT score, holder count, top 10 distribution, mint and freeze authority, security flags |
| `GET /onchain/networks/solana/tokens/{address}/top_holders` | Exact top holders |
| `GET /onchain/networks/solana/pools/{pool}/ohlcv/hour` | Price chart and 24h drawdown |
| `GET /onchain/simple/networks/solana/token_price/{address}` | Live price with 24h change |

The live backend uses the CoinGecko Analyst plan. Without a CoinGecko key, the backend falls back to the public GeckoTerminal endpoint and labels the data source in the UI. Top holder and info data may be unavailable in that mode, and the report says so instead of inventing data.

## How Solana is used

- Token addresses are validated as Solana public keys before any analysis
- Wallet addresses are rejected with a clear message, so users paste a token mint address, not a wallet address
- The mint account is read directly from Solana RPC with `getAccountInfo` as a second check on mint authority, freeze authority, supply, and decimals
- If Solana RPC is unreachable, the analysis still completes from CoinGecko data and the report notes the onchain check was unavailable
- No wallet login is needed for the MVP

## Tech stack

- Frontend: React, TypeScript, Vite, Tailwind CSS, shadcn/ui style components, TradingView Lightweight Charts
- Backend: Node.js, Express, TypeScript
- Data: CoinGecko API, Solana RPC
- AI memo: Gemini 3.6 Flash, model `gemini-3.6-flash`, through the Google OpenAI-compatible endpoint
- Storage: in-memory cache with a short TTL, plus JSON files for analysis history and watchlist. No Postgres, Redis, or job queue in the MVP

The UI follows real token analytics products. RugCheck is the main model for the score-first report, Birdeye is the secondary pattern for the Price, Info, Security, Holders, and Markets tabs, and the search preview follows the Phantom pattern. Light theme is the default, with a dark theme switch.

## Project structure

```text
token-intelligence-agent/
  README.md
  index.html          Frontend entry
  src/                React frontend
  public/             Logo and public assets
  vite.config.ts      Vite config, proxies /api in local dev
  backend/            Node.js and Express backend
  backend/src/        API routes, CoinGecko client, Solana client, risk engine, AI memo
  backend/data/       Analysis history and watchlist JSON, created at runtime
```

## Setup

### 1. Backend

```bash
cd backend
cp .env.example .env
npm install
npm run dev
```

Backend runs at http://localhost:3001

Add your CoinGecko Analyst key and Gemini key to `backend/.env`. Never commit `.env`.

### 2. Frontend

From the repo root:

```bash
cp .env.example .env
npm install
npm run dev
```

Frontend runs at http://localhost:5173 and proxies `/api` to the backend in local dev.

### 3. Try it

Open the frontend and paste a Solana token mint address, for example BONK:

```text
DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263
```

Or click an example token: BONK, WIF, JUP, or Wrapped SOL.

## Environment variables

Backend, in `backend/.env`, copy from `backend/.env.example`:

| Variable | Required | Notes |
| --- | --- | --- |
| `COINGECKO_API_KEY` | Recommended | CoinGecko Analyst plan key. Without it, public GeckoTerminal data is used and some holder and security data is unavailable |
| `LLM_API_KEY` | No | Gemini API key from Google AI Studio. Without it, the memo is written by a rule-based writer and labelled as such |
| `LLM_BASE_URL` | No | Default `https://generativelanguage.googleapis.com/v1beta/openai` |
| `LLM_MODEL` | No | Default `gemini-3.6-flash` |
| `SOLANA_RPC_URL` | No | Default `https://api.mainnet-beta.solana.com` |
| `PORT` | No | Default `3001` |

Frontend, in `.env` at the repo root, copy from `.env.example`:

| Variable | Required | Notes |
| --- | --- | --- |
| `VITE_API_URL` | No | Backend base URL for the deployed frontend. Leave empty for local dev proxy |

Never put API keys in the frontend.

## API

| Method | Endpoint | Purpose |
| --- | --- | --- |
| GET | `/api/health` | Backend status and data source |
| GET | `/api/tokens/:address` | Token preview and mint check |
| POST | `/api/analysis` | Start an analysis |
| GET | `/api/analysis/:id` | Analysis report and status |
| GET | `/api/analysis/history` | Previous analyses |
| GET | `/api/watchlist` | Watchlist |
| POST | `/api/watchlist` | Add a token to the watchlist |
| DELETE | `/api/watchlist/:id` | Remove a token from the watchlist |

## Tests

```bash
cd backend
npm test
```

Risk engine and CoinGecko client tests run with Vitest.

## Screenshots

Add 2 to 4 screenshots from the live app here before submission: home page, BONK report, holders or security tab, and watchlist or history.

## Attribution

Data by CoinGecko API. Market and onchain data is attributed in the UI wherever it appears, following the CoinGecko attribution guide.

Solana onchain data via CoinGecko and Solana RPC. Not financial advice.
