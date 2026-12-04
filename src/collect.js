import 'dotenv/config';
import { mkdirSync, writeFileSync } from 'fs';
import { ASSETS } from './config.js';
import { fetchTokenPrice } from './coingecko.js';
import { fetchPythPrice } from './pyth.js';
import { fetchScopePrice } from './kamino.js';
import { isMarketOpen } from './market-hours.js';

const COINGECKO_API_KEY = process.env.COINGECKO_API_KEY;
const SOLANA_RPC_URL   = process.env.SOLANA_RPC_URL;

if (!COINGECKO_API_KEY) throw new Error('COINGECKO_API_KEY is not set');
if (!SOLANA_RPC_URL)    throw new Error('SOLANA_RPC_URL is not set');

// ── Fetch all three sources for one asset ─────────────────────────────────────
async function collectAsset(asset, marketOpen) {
  const [cgResult, pythResult, kaminoResult] = await Promise.allSettled([
    fetchTokenPrice(asset.mint, COINGECKO_API_KEY),
    fetchPythPrice(SOLANA_RPC_URL, asset.pythAccount),
    fetchScopePrice(SOLANA_RPC_URL, asset.kaminoNames),
  ]);

  const tokenPrice   = cgResult.status      === 'fulfilled' ? cgResult.value.price        : null;
  const pythPrice    = pythResult.status     === 'fulfilled' ? pythResult.value.price       : null;
  const pythAgeMin   = pythResult.status     === 'fulfilled' ? pythResult.value.ageMin      : null;
  const kaminoPrice  = kaminoResult.status   === 'fulfilled' ? kaminoResult.value.price     : null;
  const kaminoAgeMin = kaminoResult.status   === 'fulfilled' ? kaminoResult.value.ageMin    : null;

  const pct = (a, b) => (a != null && b != null && b !== 0)
    ? ((a - b) / b * 100)
    : null;

  return {
    symbol:            asset.symbol,
    token_price:       tokenPrice,
    pyth_price:        pythPrice,
    pyth_age_min:      pythAgeMin,
    kamino_price:      kaminoPrice,
    kamino_age_min:    kaminoAgeMin,
    gap_vs_pyth_pct:   pct(tokenPrice, pythPrice),
    gap_vs_kamino_pct: pct(tokenPrice, kaminoPrice),
    market_open:       marketOpen,
    observed_at:       new Date().toISOString(),
    _errors: {
      coingecko: cgResult.status      === 'rejected' ? cgResult.reason.message      : null,
      pyth:      pythResult.status    === 'rejected' ? pythResult.reason.message     : null,
      kamino:    kaminoResult.status  === 'rejected' ? kaminoResult.reason.message   : null,
    },
  };
}

// ── Format table ──────────────────────────────────────────────────────────────
function formatTable(rows) {
  const fmt = {
    price:  v => v != null ? `$${v.toFixed(2)}` : 'error',
    age:    v => v != null ? `${v.toFixed(1)}m`  : 'error',
    pct:    v => v != null ? `${v >= 0 ? '+' : ''}${v.toFixed(2)}%` : 'n/a',
    bool:   v => v ? 'YES' : 'NO',
  };

  const cols = [
    { h: 'Symbol',      w: 7,  fn: r => r.symbol },
    { h: 'Token $',     w: 10, fn: r => fmt.price(r.token_price) },
    { h: 'Pyth $',      w: 10, fn: r => fmt.price(r.pyth_price) },
    { h: 'PyAge',       w: 10, fn: r => fmt.age(r.pyth_age_min) },
    { h: 'Kamino $',    w: 10, fn: r => fmt.price(r.kamino_price) },
    { h: 'KmAge',       w: 7,  fn: r => fmt.age(r.kamino_age_min) },
    { h: 'Gap/Pyth',    w: 10, fn: r => fmt.pct(r.gap_vs_pyth_pct) },
    { h: 'Gap/Kamino',  w: 11, fn: r => fmt.pct(r.gap_vs_kamino_pct) },
    { h: 'Mkt',         w: 4,  fn: r => fmt.bool(r.market_open) },
  ];

  const sep    = cols.map(c => '-'.repeat(c.w)).join('-+-');
  const header = cols.map(c => c.h.padEnd(c.w)).join(' | ');
  const lines  = [header, sep];

  for (const row of rows) {
    lines.push(cols.map(c => c.fn(row).padEnd(c.w)).join(' | '));
    const errs = Object.entries(row._errors)
      .filter(([, v]) => v)
      .map(([k, v]) => `  ${row.symbol} ${k} error: ${v}`);
    lines.push(...errs);
  }

  return lines.join('\n');
}

// ── Main ──────────────────────────────────────────────────────────────────────
const marketOpen = isMarketOpen();
console.log(`\nRWA Watch Solana — ${new Date().toISOString()}`);
console.log(`NYSE market open: ${marketOpen ? 'YES' : 'NO'}\n`);
console.log('Fetching all sources…\n');

const rows = await Promise.all(ASSETS.map(a => collectAsset(a, marketOpen)));

console.log(formatTable(rows));
console.log(`\nObserved at: ${rows[0]?.observed_at ?? new Date().toISOString()}`);

// ── Save JSON ─────────────────────────────────────────────────────────────────
mkdirSync('output', { recursive: true });
writeFileSync(
  'output/latest.json',
  JSON.stringify({ observed_at: new Date().toISOString(), market_open: marketOpen, rows }, null, 2)
);
console.log('\nSaved → output/latest.json');
