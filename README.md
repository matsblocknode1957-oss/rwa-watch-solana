# RWA Watch · Solana

Tokenised stocks (xStocks) on Solana vs the oracle price Kamino lends against, checked every 15 minutes.

- Live dashboard: https://rwa-watch-solana.netlify.app
- API: https://rwa-watch-solana.netlify.app/api/check?asset=NVDA
- Demo video: https://youtu.be/JcRDkGfz1Pk

Built for **Long Tail (CoinGecko × Superteam)** by FintechCheck.

## What we found (Fri 4 – Sun 6 Dec 2026)

- Kamino's NVDAx oracle price held **one value ($139.13) for 47+ hours** from Fri 4 Dec 21:17 UTC.
- Its timestamp stayed fresh the whole time, so a simple "is the oracle stale?" age check said everything was fine.
- Over the same weekend NVDAx tokens on Solana ranged from **$132.82 to $142.75**. The peak gap logged in one episode was **5.32%**.
- The same weekend on Arbitrum, RWA Watch (CMC + Chainlink) showed NVDA tokens 2–3% away from Chainlink. Two chains, independent data.

**Being straight about it:** an oracle holding its price while the US market is shut is likely by design. The risk is that a fresh timestamp hides it. RWA Watch checks the **value**, not just the timestamp.

## What's new vs RWA Watch (Arbitrum)

RWA Watch (built for the CMC hackathon) compares tokenised stocks to Chainlink on Arbitrum using CoinMarketCap data. This project is new work, built from 4 Dec 2026:

- **New chain:** Solana xStocks (NVDAx, SPYx, TSLAx, QQQx)
- **New data source:** CoinGecko on-chain API
- **New oracle:** Kamino Scope "Checked" prices (Chainlink Data Streams), the price Kamino actually lends against
- **New check:** frozen-value detection (value unchanged for 8+ readings while tokens moved more than 0.5%)
- **Episodes:** each gap or freeze is logged with start, end, duration and peak gap

## How the CoinGecko API is used

- Endpoint: `/onchain/networks/solana/tokens/{mint}/pools` (CoinGecko Pro on-chain API)
- For each xStock we take **every Solana pool** that holds it, ignore pools under **$50k** liquidity, and compute a **liquidity-weighted** token price.
- We check whether the token is the base or the quote in each pool and use the matching price.
- Code: `src/coingecko.js`

## How Solana is used

- All prices come from Solana mainnet. Token prices are from Solana DEX pools (via CoinGecko on-chain data, network `solana`).
- The oracle price is read straight from Kamino's Scope price account on Solana using `@kamino-finance/scope-sdk` and a Solana RPC (Helius).
- Assets are Solana xStocks, identified by their SPL token mint addresses (see `src/config.js`).

## How it works

1. **Collector** (Railway cron, every 15 minutes): CoinGecko token price + Kamino Scope oracle price (Solana RPC) + NYSE calendar (open/closed, holidays, early closes).
2. **Verdict:** gap thresholds of 1% / 2% when the market is open, 1.5% / 3% when closed → OK / CAUTION / DO_NOT_TRUST, plus the frozen-value flag.
3. **Storage:** every reading saved in Supabase.
4. **API + dashboard** (Netlify): `/api/check?asset=NVDA` returns the verdict as JSON; the dashboard shows cards, price and gap charts with closed-market shading, and the episodes table.
5. **Live alerts** on Telegram (t.me/rwawatch_alerts, tagged [Solana]): posts when Kamino's oracle stays frozen longer than a normal overnight (18h+), when it moves again, and when a gap hits DO NOT TRUST.

## Example API response (real, 6 Dec 2026 20:46 UTC, trimmed)

```json
{
  "asset": "NVDAx",
  "token_price": 140.895,
  "oracle": "Kamino Scope (Chainlink Data Streams)",
  "oracle_price": 139.126,
  "gap_pct": 1.2714,
  "verdict": "OK",
  "oracle_frozen": true,
  "frozen_since": "2026-12-04T21:17:38Z",
  "market_open": false
}
```

## Screenshots

![Asset cards](docs/screenshots/01-cards.png)
![NVDAx price vs Kamino oracle](docs/screenshots/02-nvdax-chart.png)
![Episodes](docs/screenshots/03-episodes.png)

## Run it yourself

Needs Node 22, a CoinGecko API key, a Solana RPC URL and a Supabase project.

1. `git clone https://github.com/matsblocknode1957-oss/rwa-watch-solana && cd rwa-watch-solana`
2. `npm install`
3. Copy `.env.example` to `.env` and fill in your own keys.
4. In the Supabase SQL Editor, run `sql/001_snapshots.sql`, `sql/002_verdicts.sql` and `sql/003_public_read.sql` in that order.
5. `node src/collect.js` collects one reading. Run it every 15 minutes with cron (we use Railway).
6. Dashboard + API: `npx netlify dev`, then open http://localhost:8888 and http://localhost:8888/api/check?asset=NVDA
7. Tests: `npm test`

## Notes

- Pyth on-chain accounts are read for reference only and are not used in verdicts.
- Data and verdicts are informational. Not financial advice.
- Price data provided by [CoinGecko](https://www.coingecko.com/en/api).

## Licence

MIT
