# AI Token Intelligence Agent

Paste a Solana token address. The agent investigates it with live CoinGecko data
and Solana onchain state, then writes a short sourced report with a deterministic
risk score.

Built for the **CoinGecko x Superteam, AI Agents track**.
Build window: Dec 1-15, 2026. Submissions close Dec 15, 2026, 23:59 UTC.

## What it does

- **Price analysis** — live price, 24h change, 24h high-to-low drawdown (CoinGecko OHLCV)
- **Volume analysis** — 24h volume, buy/sell counts
- **Liquidity analysis** — total liquidity, top pool age, liquidity vs market cap
- **Whale and holder analysis** — top 10 holder share, largest holder, holder count
- **Security checks** — mint authority, freeze authority, CoinGecko GT score,
  cross-checked against the mint account read directly from Solana RPC
- **Risk score** — deterministic 0-100 score, bands Safe (70+), Caution (40-69),
  Danger (below 40). Every rule shows the exact number behind it.
- **AI memo** — plain-English findings and conclusion, written only from the
  fetched numbers. The LLM never invents metrics and never sets the score.
- **Watchlist** — save tokens and re-run a full analysis on them later.

## How CoinGecko API is used

All CoinGecko calls run server-side in `backend/`; the API key never reaches
the browser. CoinGecko is the source of truth for market and pool data.

| Endpoint | Used for |
| --- | --- |
| `GET /onchain/networks/solana/tokens/{address}?include=top_pools` | Price, FDV, market cap, liquidity, 24h volume, top pools |
| `GET /onchain/networks/solana/tokens/{address}/info` | GT score, holder count, top 10 distribution, mint/freeze authority, honeypot flag (Analyst plan) |
| `GET /onchain/networks/solana/tokens/{address}/top_holders` | Exact top holders (Analyst plan) |
| `GET /onchain/networks/solana/pools/{pool}/ohlcv/hour` | 24h drawdown from hourly closes |
| `GET /onchain/simple/networks/solana/token_price/{address}` | Live price with 24h change |

Without a CoinGecko key, the backend uses the public GeckoTerminal endpoint
(`api.geckoterminal.com`, no key) for token and pool data and labels the data
source as `public-geckoterminal` in the UI. Top-holder and info endpoints are
unavailable in that mode and the report says so instead of inventing data.

Note: the public endpoint is heavily rate-limited (it answers 429, and
sometimes 404, after only a handful of rapid calls from one IP). The backend
retries transient failures with backoff, and if the chart data still cannot be
fetched the report completes anyway and says the chart is unavailable. With a
real Analyst key the Pro endpoint is far more reliable, so claim the key
before recording the demo.

## How Solana is used

- Token addresses are validated as Solana public keys before any analysis.
- The mint account is read directly from Solana RPC (`getAccountInfo`) as a
  second check on mint authority, freeze authority, supply, and decimals.
  If the RPC is unreachable, the analysis still completes from CoinGecko data
  and the report says the onchain check was unavailable.
- No wallet login is needed for the MVP (Phantom integration is out of scope).

## UI model (real references, no AI mockups)

The UI follows real products, not generated images (see `../UI_REFERENCES.md`):

- **RugCheck (rugcheck.xyz)** is the main model for the report: score card on
  top with a Safe / Caution / Danger label and a Risks box naming each risk,
  then tiles for Overview, Markets, Holders, Security and Watchlist, then a
  Token Overview table with every number and its source.
- **Birdeye (birdeye.so)** is the secondary pattern: tabs Price, Info,
  Security, Holders, Markets on the report page, with the chart in the centre
  and stats on the side.
- **Phantom search UX**: typing an address shows a rich preview card with
  live price, 24h change, sparkline, and a Verified/Unverified badge at the
  list level, before the full report loads.
- **Charts** use TradingView Lightweight Charts (Apache-2.0) with real
  CoinGecko OHLCV data over 24H, 7D, and 30D windows. Insufficient history is
  labelled rather than stretched into a mostly empty chart; no drawn or fake data.
- Built with React + TypeScript + Vite, Tailwind CSS, and shadcn/ui-style
  components (Card, Badge, Input, Button, Skeleton, Table, Tabs). Dark theme,
  green for up, red for down, amber for warning.

Verified badge meaning: "Verified" means the mint authority AND the freeze
authority are both revoked, checked onchain. It is not a CoinGecko listing
badge.

## Project structure

```
ai-token-intelligence/
  README.md
  frontend/    React + TypeScript + Vite, Tailwind, shadcn/ui components,
               TradingView Lightweight Charts
  backend/     Node.js + Express + TypeScript
  backend/data/  analyses.json + watchlist.json (created at runtime, git-ignored)
```

No Postgres, Redis, or job queue in the MVP: the backend uses an in-memory
cache with a short TTL and JSON files for reports and the watchlist.

## Setup

### 1. Backend

```bash
cd backend
cp .env.example .env
# Add your CoinGecko Analyst key to .env (see below), then:
npm install
npm run dev     # http://localhost:3001
```

### 2. Frontend

```bash
cd frontend
cp .env.example .env   # optional, defaults work for local dev
npm install
npm run dev     # http://localhost:5173 (proxies /api to the backend)
```

### 3. Try it

Paste a Solana token address, for example wrapped SOL
`So11111111111111111111111111111111111111112`, or click a quick-pick
(BONK, JUP, WIF). The report polls `GET /api/analysis/:id` until it is done.

## Environment variables

Backend (`backend/.env`, copy from `backend/.env.example`):

| Variable | Required | Notes |
| --- | --- | --- |
| `COINGECKO_API_KEY` | No, but recommended | Analyst plan key. Claim the free hackathon key by **Dec 12, 2026, 23:59 UTC**. Without it, public GeckoTerminal data is used and top-holder endpoints are unavailable. |
| `LLM_API_KEY` | No | OpenAI-compatible key for the AI memo. Without it, the memo is written by a deterministic rule-based writer from the fetched numbers and is labelled as such. |
| `LLM_BASE_URL` | No | Default `https://api.openai.com/v1` |
| `LLM_MODEL` | No | Default `gpt-4o-mini` |
| `SOLANA_RPC_URL` | No | Default `https://api.mainnet-beta.solana.com` |
| `PORT` | No | Default `3001` |

Frontend (`frontend/.env`, copy from `frontend/.env.example`): only
`VITE_API_URL`. Never put API keys in the frontend.

## API

| Method | Endpoint | Purpose |
| --- | --- | --- |
| GET | `/api/health` | Backend status and data source |
| GET | `/api/tokens/:address` | Token info + mint check |
| POST | `/api/analysis` | Start an investigation, returns a job id |
| GET | `/api/analysis/:id` | Report, with `status` pending / done / failed |
| GET | `/api/analysis/history` | Previous reports |
| GET | `/api/watchlist` | Watchlist |
| POST | `/api/watchlist` | Add a token to the watchlist |
| DELETE | `/api/watchlist/:id` | Remove a watched token |

## Tests

```bash
cd backend
npm test   # risk-engine tests (vitest), 8 tests
```

## Attribution

Data by CoinGecko API. Market and onchain data is attributed in the UI wherever
it appears, following the CoinGecko attribution guide.
