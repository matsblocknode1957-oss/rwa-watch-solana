import { MIN_POOL_LIQUIDITY_USD } from './config.js';

const BASE = 'https://pro-api.coingecko.com/api/v3/onchain';

export async function fetchTokenPrice(mint, apiKey) {
  const url = `${BASE}/networks/solana/tokens/${encodeURIComponent(mint)}/pools?page=1`;
  const res = await fetch(url, {
    headers: { 'x-cg-pro-api-key': apiKey },
  });

  if (!res.ok) {
    const body = await res.text().catch(() => '');
    throw new Error(`CoinGecko HTTP ${res.status}: ${body.slice(0, 120)}`);
  }

  const json = await res.json();
  const pools = (json.data ?? [])
    .map(p => ({
      address: p.id ?? '',
      reserve_usd: parseFloat(p.attributes?.reserve_in_usd ?? 0),
      base_price: parseFloat(p.attributes?.base_token_price_usd ?? 0),
      dex: p.relationships?.dex?.data?.id ?? '',
    }))
    .filter(p => p.reserve_usd >= MIN_POOL_LIQUIDITY_USD && p.base_price > 0);

  if (!pools.length) {
    throw new Error(`No pools ≥$${MIN_POOL_LIQUIDITY_USD.toLocaleString()} liquidity`);
  }

  const totalLiq = pools.reduce((s, p) => s + p.reserve_usd, 0);
  const price = pools.reduce((s, p) => s + p.base_price * (p.reserve_usd / totalLiq), 0);

  return { price, poolCount: pools.length, totalLiquidityUsd: totalLiq };
}
