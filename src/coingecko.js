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
  // CoinGecko pool lists contain pools where the token is EITHER base or quote.
  // base_token_price_usd is always the BASE token's price, not necessarily our mint.
  // We must check which side the queried mint is on and pick the matching price field.
  const mintId = `solana_${mint}`;

  const pools = (json.data ?? [])
    .map(p => {
      const a    = p.attributes ?? {};
      const rels = p.relationships ?? {};
      const baseId  = rels.base_token?.data?.id  ?? '';
      const quoteId = rels.quote_token?.data?.id ?? '';
      const isBase  = baseId  === mintId;
      const isQuote = quoteId === mintId;
      if (!isBase && !isQuote) return null; // unexpected; skip

      const price = isBase
        ? parseFloat(a.base_token_price_usd  ?? 0)
        : parseFloat(a.quote_token_price_usd ?? 0);

      return {
        address:     p.id ?? '',
        dex:         rels.dex?.data?.id ?? '',
        reserve_usd: parseFloat(a.reserve_in_usd ?? 0),
        price,
        side:        isBase ? 'base' : 'quote',
      };
    })
    .filter(p => p !== null && p.reserve_usd >= MIN_POOL_LIQUIDITY_USD && p.price > 0);

  if (!pools.length) {
    throw new Error(`No pools ≥$${MIN_POOL_LIQUIDITY_USD.toLocaleString()} liquidity`);
  }

  const totalLiq = pools.reduce((s, p) => s + p.reserve_usd, 0);
  const price    = pools.reduce((s, p) => s + p.price * (p.reserve_usd / totalLiq), 0);

  return { price, poolCount: pools.length, totalLiquidityUsd: totalLiq };
}
