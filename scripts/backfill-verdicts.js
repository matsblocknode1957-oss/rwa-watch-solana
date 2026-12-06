// Recompute verdict, oracle_frozen, frozen_since for all existing rows using the
// same logic as the collector.  Processes rows in time order so each row sees
// the same history that the collector would have seen when it ran.
//
// DRY RUN by default — prints a summary without writing.
// Pass --apply to write changes to the database.

import 'dotenv/config';
import { createClient } from '@supabase/supabase-js';
import { gapVerdict, checkFrozen } from '../src/verdicts.js';

const APPLY = process.argv.includes('--apply');

const SUPABASE_URL = process.env.SUPABASE_URL;
const SUPABASE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;

if (!SUPABASE_URL) throw new Error('SUPABASE_URL is not set');
if (!SUPABASE_KEY) throw new Error('SUPABASE_SERVICE_ROLE_KEY is not set');

const supabase = createClient(SUPABASE_URL, SUPABASE_KEY, {
  auth: { persistSession: false },
});

console.log(`Backfill verdicts — ${APPLY ? 'APPLY MODE' : 'DRY RUN'}\n`);

// ── Fetch all rows ordered oldest-first ──────────────────────────────────────
const { data: allRows, error: fetchError } = await supabase
  .from('rwa_snapshots')
  .select('id, symbol, gap_vs_kamino_pct, market_open, kamino_price, token_price, observed_at, verdict, oracle_frozen, frozen_since')
  .order('observed_at', { ascending: true });

if (fetchError) throw new Error(`Fetch failed: ${fetchError.message}`);
console.log(`Fetched ${allRows.length} rows.\n`);

// ── Group by symbol (preserving ascending time order) ────────────────────────
const bySymbol = {};
for (const row of allRows) {
  (bySymbol[row.symbol] ??= []).push(row);
}

// ── Normalise timestamps for comparison (handles Z vs +00:00 format drift) ──
const normTs = t => (t ? new Date(t).getTime() : null);

// ── Recompute ─────────────────────────────────────────────────────────────────
const diffs = [];
const changesBySymbol = {};
const latestFrozenSince = {}; // most-recent computed frozen_since per symbol

for (const [symbol, rows] of Object.entries(bySymbol)) {
  changesBySymbol[symbol] = 0;

  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];

    // History seen by the collector when it inserted this row:
    // all prior rows for this symbol, most-recent first.
    const historyBefore = rows.slice(0, i).reverse();

    const newVerdict      = gapVerdict(row.gap_vs_kamino_pct, row.market_open);
    const { oracle_frozen: newFrozen, frozen_since: newFrozenSince } =
      checkFrozen(historyBefore);

    if (newFrozen) latestFrozenSince[symbol] = newFrozenSince;

    const changed =
      newVerdict !== row.verdict ||
      Boolean(newFrozen) !== Boolean(row.oracle_frozen) ||
      normTs(newFrozenSince) !== normTs(row.frozen_since);

    if (changed) {
      diffs.push({
        id:     row.id,
        symbol,
        old: { verdict: row.verdict,   oracle_frozen: row.oracle_frozen,   frozen_since: row.frozen_since },
        new: { verdict: newVerdict,     oracle_frozen: newFrozen,           frozen_since: newFrozenSince },
      });
      changesBySymbol[symbol]++;
    }
  }
}

// ── Print summary ─────────────────────────────────────────────────────────────
console.log('── Summary ──────────────────────────────────────────────────────');
console.log(`Total rows that would change: ${diffs.length}`);
for (const [symbol, count] of Object.entries(changesBySymbol)) {
  console.log(`  ${symbol}: ${count} row${count === 1 ? '' : 's'}`);
}

for (const [symbol, frozenSince] of Object.entries(latestFrozenSince)) {
  console.log(`\n${symbol} frozen_since (most-recent frozen row after backfill): ${frozenSince}`);
}
if (Object.keys(latestFrozenSince).length === 0) {
  console.log('\nNo oracle_frozen rows detected in any symbol.');
}

if (!APPLY) {
  console.log('\nDry run complete — no rows written.  Re-run with --apply to commit.');
  process.exit(0);
}

// ── Apply ─────────────────────────────────────────────────────────────────────
let applied = 0;
let failed  = 0;

for (const diff of diffs) {
  const { error } = await supabase
    .from('rwa_snapshots')
    .update({
      verdict:       diff.new.verdict,
      oracle_frozen: diff.new.oracle_frozen,
      frozen_since:  diff.new.frozen_since,
    })
    .eq('id', diff.id);

  if (error) {
    console.error(`  Failed row ${diff.id} (${diff.symbol}): ${error.message}`);
    failed++;
  } else {
    applied++;
  }
}

console.log(`\nApplied ${applied} update${applied === 1 ? '' : 's'}; ${failed} failed.`);
process.exit(failed > 0 ? 1 : 0);
