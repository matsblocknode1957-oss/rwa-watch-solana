# RWA Watch — Solana

Price-gap monitor for xStock tokenized US equities on Solana.
Compares live DEX token prices against Pyth on-chain oracles and Kamino Scope prices.

Built for the **Coingecko × Superteam Long Tail** hackathon (Dec 2026).

## What's new vs RWA Watch

| Feature | RWA Watch (EVM) | RWA Watch Solana |
|---|---|---|
| Chain | Ethereum / Base | **Solana** |
| Token price source | Chainlink / Uniswap | **CoinGecko onchain API (Raydium, Orca, Meteora pools)** |
| Oracle price source | Chainlink Data Streams | **Pyth Push Oracle — on-chain account read (no Hermes key)** |
| Second oracle | — | **Kamino Scope (Chainlink Data Streams via Scope aggregator)** |
| Assets | USDC, USDT stablecoins | **NVDAx, SPYx, TSLAx, QQQx (xStock tokenized equities)** |
| Gap type | Depeg from $1.00 | **Peg gap vs stale equity oracle (overnight / weekend risk)** |

## Quick start

```bash
cp .env.example .env   # fill in COINGECKO_API_KEY and SOLANA_RPC_URL
npm install
node src/collect.js
```

## Environment variables

| Variable | Description |
|---|---|
| `COINGECKO_API_KEY` | CoinGecko Pro API key (onchain endpoint) |
| `SOLANA_RPC_URL` | Solana mainnet RPC (e.g. Helius, QuickNode, or public) |

## Output

- **stdout**: formatted table (token price, Pyth price, Pyth age, Kamino price, Kamino age, gap %)
- **output/latest.json**: machine-readable JSON snapshot

## SQL

`sql/001_snapshots.sql` — `CREATE TABLE` for Supabase. Run manually; RLS enabled, no policies.
