import 'dotenv/config';
import { mkdirSync, writeFileSync } from 'fs';
import { createClient } from '@supabase/supabase-js';
import { ASSETS } from './config.js';
import { fetchTokenPrice } from './coingecko.js';
import { fetchPythPrice } from './pyth.js';
import { fetchScopePrice } from './kamino.js';
import { isMarketOpen } from './market-hours.js';
import { gapVerdict, checkFrozen } from './verdicts.js';
import { findAlerts } from './alerts.js';
import { sendAlert } from './telegram.js';

const COINGECKO_API_KEY = process.env.COINGECKO_API_KEY;
const SOLANA_RPC_URL    = process.env.SOLANA_RPC_URL;
const SUPABASE_URL      = process.env.SUPABASE_URL;
const SUPABASE_KEY      = process.env.SUPABASE_SERVICE_ROLE_KEY;

if (!COINGECKO_API_KEY) throw new Error('COINGECKO_API_KEY is not set');
if (!SOLANA_RPC_URL)    throw new Error('SOLANA_RPC_URL is not set');
if (!SUPABASE_URL)      throw new Error('SUPABASE_URL is not set');
if (!SUPABASE_KEY)      throw new Error('SUPABASE_SERVICE_ROLE_KEY is not set');

const supabase = createClient(SUPABASE_URL, SUPABASE_KEY, {
  auth: { persistSession: false },
});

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

// ── Fetch price history for frozen-oracle check (last 4 days ≈ 384 readings) ──
async function fetchRecentRows(symbol) {
  const since = new Date(Date.now() - 4 * 24 * 60 * 60 * 1000).toISOString();
  const { data, error } = await supabase
    .from('rwa_snapshots')
    .select('kamino_price, token_price, observed_at, verdict, oracle_frozen, frozen_since, gap_vs_kamino_pct, market_open')
    .eq('symbol', symbol)
    .gte('observed_at', since)
    .order('observed_at', { ascending: false });
  if (error) {
    console.warn(`  history fetch failed for ${symbol}: ${error.message}`);
    return [];
  }
  return data ?? [];
}

// ── Format table (Kamino headline; Pyth as reference-only side column) ────────
function formatTable(rows) {
  const fmt = {
    price:   v => v != null ? `$${v.toFixed(2)}` : 'error',
    age:     v => v != null ? `${v.toFixed(1)}m`  : 'error',
    pct:     v => v != null ? `${v >= 0 ? '+' : ''}${v.toFixed(2)}%` : 'n/a',
    bool:    v => v ? 'YES' : 'NO',
    verdict: v => v ?? 'n/a',
    frozen:  v => v ? 'FROZEN' : '-',
  };

  const cols = [
    { h: 'Symbol',        w: 7,  fn: r => r.symbol },
    { h: 'Token $',       w: 10, fn: r => fmt.price(r.token_price) },
    { h: 'Kamino $',      w: 10, fn: r => fmt.price(r.kamino_price) },
    { h: 'Gap/Kamino',    w: 11, fn: r => fmt.pct(r.gap_vs_kamino_pct) },
    { h: 'Verdict',       w: 13, fn: r => fmt.verdict(r.verdict) },
    { h: 'Frozen?',       w: 7,  fn: r => fmt.frozen(r.oracle_frozen) },
    { h: 'KmAge',         w: 7,  fn: r => fmt.age(r.kamino_age_min) },
    { h: 'Pyth (stale)',  w: 13, fn: r => fmt.price(r.pyth_price) },
    { h: 'PyAge',         w: 10, fn: r => fmt.age(r.pyth_age_min) },
    { h: 'Gap/Pyth',      w: 10, fn: r => fmt.pct(r.gap_vs_pyth_pct) },
    { h: 'Mkt',           w: 4,  fn: r => fmt.bool(r.market_open) },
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

  lines.push('');
  lines.push('† Pyth prices are on-chain snapshots not used by Kamino/Scope; displayed for reference only');

  return lines.join('\n');
}

// ── Main ──────────────────────────────────────────────────────────────────────
const marketOpen = isMarketOpen();
console.log(`\nRWA Watch Solana — ${new Date().toISOString()}`);
console.log(`NYSE market open: ${marketOpen ? 'YES' : 'NO'}\n`);
console.log('Fetching all sources…\n');

const rows = await Promise.all(ASSETS.map(a => collectAsset(a, marketOpen)));

// ── Verdicts ──────────────────────────────────────────────────────────────────
const history = await Promise.all(rows.map(r => fetchRecentRows(r.symbol)));
for (let i = 0; i < rows.length; i++) {
  rows[i].verdict = gapVerdict(rows[i].gap_vs_kamino_pct, marketOpen);
  const { oracle_frozen, frozen_since } = checkFrozen(history[i]);
  rows[i].oracle_frozen = oracle_frozen;
  rows[i].frozen_since  = frozen_since;
}

console.log(formatTable(rows));
console.log(`\nObserved at: ${rows[0]?.observed_at ?? new Date().toISOString()}`);

// ── Sanity check: warn if two live sources diverge >5% while market is open ──
if (marketOpen) {
  const PYTH_STALE_MIN = 480;
  for (const row of rows) {
    const sources = [];
    if (row.token_price  != null) sources.push({ name: 'token',  price: row.token_price });
    if (row.kamino_price != null) sources.push({ name: 'kamino', price: row.kamino_price });
    if (row.pyth_price != null && (row.pyth_age_min == null || row.pyth_age_min < PYTH_STALE_MIN)) {
      sources.push({ name: 'pyth', price: row.pyth_price });
    }
    for (let i = 0; i < sources.length; i++) {
      for (let j = i + 1; j < sources.length; j++) {
        const a = sources[i], b = sources[j];
        const pct = Math.abs((a.price - b.price) / b.price * 100);
        if (pct > 5) {
          console.warn(
            `\n⚠  ${row.symbol} SANITY: ${a.name} ($${a.price.toFixed(2)}) vs ${b.name}` +
            ` ($${b.price.toFixed(2)}) differ by ${pct.toFixed(1)}% while market is OPEN`
          );
        }
      }
    }
  }
}

// ── Save JSON ─────────────────────────────────────────────────────────────────
mkdirSync('output', { recursive: true });
writeFileSync(
  'output/latest.json',
  JSON.stringify({ observed_at: new Date().toISOString(), market_open: marketOpen, rows }, null, 2)
);
console.log('\nSaved → output/latest.json');

// ── Insert into Supabase ──────────────────────────────────────────────────────
const dbRows = rows.map(r => ({
  symbol:            r.symbol,
  token_price:       r.token_price,
  pyth_price:        r.pyth_price,
  pyth_age_min:      r.pyth_age_min,
  kamino_price:      r.kamino_price,
  kamino_age_min:    r.kamino_age_min,
  gap_vs_pyth_pct:   r.gap_vs_pyth_pct,
  gap_vs_kamino_pct: r.gap_vs_kamino_pct,
  market_open:       r.market_open,
  observed_at:       r.observed_at,
  verdict:           r.verdict,
  oracle_frozen:     r.oracle_frozen,
  frozen_since:      r.frozen_since,
}));

const { error: insertError } = await supabase
  .from('rwa_snapshots')
  .insert(dbRows);

if (insertError) {
  console.error('Supabase insert failed:', insertError.message);
  process.exit(1);
}

console.log(`Inserted ${dbRows.length} rows → rwa_snapshots`);

// ── Alerts ────────────────────────────────────────────────────────────────────
// history[i][0] is the row saved just before this run (desc order, pre-insert).
try {
  for (let i = 0; i < rows.length; i++) {
    const prevRow  = history[i][0] ?? null;
    const messages = findAlerts(prevRow, rows[i]);
    for (const text of messages) {
      await sendAlert(text);
    }
  }
} catch (err) {
  console.error(`alerts error: ${err.message}`);
}

process.exit(0);
