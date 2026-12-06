import { test } from 'node:test';
import assert from 'node:assert/strict';
import { gapVerdict, checkFrozen } from '../src/verdicts.js';

// ── gapVerdict: open market ───────────────────────────────────────────────────

test('gapVerdict open: OK below 1 %', () => {
  assert.equal(gapVerdict(0,     true), 'OK');
  assert.equal(gapVerdict(0.5,   true), 'OK');
  assert.equal(gapVerdict(-0.99, true), 'OK');
});

test('gapVerdict open: CAUTION at [1 %, 2 %)', () => {
  assert.equal(gapVerdict(1.0,  true), 'CAUTION');
  assert.equal(gapVerdict(-1.5, true), 'CAUTION');
  assert.equal(gapVerdict(1.99, true), 'CAUTION');
});

test('gapVerdict open: DO_NOT_TRUST at >= 2 %', () => {
  assert.equal(gapVerdict(2.0,  true), 'DO_NOT_TRUST');
  assert.equal(gapVerdict(-3.5, true), 'DO_NOT_TRUST');
});

// ── gapVerdict: closed market ─────────────────────────────────────────────────

test('gapVerdict closed: OK below 1.5 %', () => {
  assert.equal(gapVerdict(0,    false), 'OK');
  assert.equal(gapVerdict(1.0,  false), 'OK');
  assert.equal(gapVerdict(1.49, false), 'OK');
});

test('gapVerdict closed: CAUTION at [1.5 %, 3 %)', () => {
  assert.equal(gapVerdict(1.5,  false), 'CAUTION');
  assert.equal(gapVerdict(-2.0, false), 'CAUTION');
  assert.equal(gapVerdict(2.99, false), 'CAUTION');
});

test('gapVerdict closed: DO_NOT_TRUST at >= 3 %', () => {
  assert.equal(gapVerdict(3.0,  false), 'DO_NOT_TRUST');
  assert.equal(gapVerdict(-4.5, false), 'DO_NOT_TRUST');
});

test('gapVerdict: null gap → null', () => {
  assert.equal(gapVerdict(null, true),  null);
  assert.equal(gapVerdict(null, false), null);
});

// ── checkFrozen helpers ───────────────────────────────────────────────────────

// Builds a most-recent-first row array.  tokenPrices may be shorter than count;
// the last element is repeated as a fallback.
function makeRows(count, kaminoPrice, tokenPrices, startIso = '2026-12-05T10:00:00Z') {
  return Array.from({ length: count }, (_, i) => {
    const t = new Date(startIso);
    t.setMinutes(t.getMinutes() - i * 15);
    return {
      kamino_price: kaminoPrice,
      token_price:  tokenPrices[i] ?? tokenPrices[tokenPrices.length - 1],
      observed_at:  t.toISOString(),
    };
  });
}

// ── checkFrozen tests ─────────────────────────────────────────────────────────

test('checkFrozen: empty / null input → not frozen', () => {
  assert.deepEqual(checkFrozen([]),   { oracle_frozen: false, frozen_since: null });
  assert.deepEqual(checkFrozen(null), { oracle_frozen: false, frozen_since: null });
});

test('checkFrozen: null kamino_price → not frozen', () => {
  const rows = makeRows(8, null, Array(8).fill(100));
  assert.deepEqual(checkFrozen(rows), { oracle_frozen: false, frozen_since: null });
});

test('checkFrozen: 7 rows (streak < 8) → not frozen', () => {
  const rows = makeRows(7, 100, Array(7).fill(101));
  assert.deepEqual(checkFrozen(rows), { oracle_frozen: false, frozen_since: null });
});

test('checkFrozen: 8 same kamino, token moves 1 % → frozen', () => {
  // token drifts from 100 (oldest) to 101 (newest) → 1 % range
  const rows = makeRows(8, 100, [101, 100.9, 100.7, 100.5, 100.3, 100.2, 100.1, 100]);
  const result = checkFrozen(rows);
  assert.equal(result.oracle_frozen, true);
  assert.equal(result.frozen_since, rows[7].observed_at);  // oldest row in streak
});

test('checkFrozen: 8 same kamino, token moves only 0.4 % → not frozen', () => {
  const rows = makeRows(8, 100, [100.4, 100.3, 100.2, 100.1, 100.1, 100.05, 100.02, 100]);
  assert.deepEqual(checkFrozen(rows), { oracle_frozen: false, frozen_since: null });
});

test('checkFrozen: streak breaks at index 4 (streak = 4 < 8) → not frozen', () => {
  const rows = [
    { kamino_price: 100, token_price: 101, observed_at: '2026-12-05T11:45:00Z' },
    { kamino_price: 100, token_price: 101, observed_at: '2026-12-05T11:30:00Z' },
    { kamino_price: 100, token_price: 101, observed_at: '2026-12-05T11:15:00Z' },
    { kamino_price: 100, token_price: 101, observed_at: '2026-12-05T11:00:00Z' },
    { kamino_price: 99,  token_price: 100, observed_at: '2026-12-05T10:45:00Z' },  // breaks streak
    { kamino_price: 100, token_price: 101, observed_at: '2026-12-05T10:30:00Z' },
    { kamino_price: 100, token_price: 101, observed_at: '2026-12-05T10:15:00Z' },
    { kamino_price: 100, token_price: 100, observed_at: '2026-12-05T10:00:00Z' },
  ];
  assert.deepEqual(checkFrozen(rows), { oracle_frozen: false, frozen_since: null });
});

test('checkFrozen: 10 rows, 9 same kamino then one different, token moves 3 % → frozen, frozen_since = rows[8]', () => {
  const rows = makeRows(9, 50, [52, 51.8, 51.5, 51.2, 51, 50.8, 50.6, 50.3, 51.2]);
  rows.push({ kamino_price: 49.5, token_price: 51, observed_at: '2026-12-05T07:45:00Z' });
  const result = checkFrozen(rows);
  assert.equal(result.oracle_frozen, true);
  assert.equal(result.frozen_since, rows[8].observed_at);  // 9th row = oldest in streak
});

test('checkFrozen: exactly 8 same kamino, token moves exactly 0.5 % → not frozen (boundary)', () => {
  // 0.5 % is NOT > 0.5 %, so stays not frozen
  const rows = makeRows(8, 100, [100.5, 100.4, 100.3, 100.2, 100.2, 100.1, 100.05, 100]);
  assert.deepEqual(checkFrozen(rows), { oracle_frozen: false, frozen_since: null });
});

test('checkFrozen: frozen_since anchors to true freeze start, not edge of window', () => {
  // 10-row frozen streak followed by 2 older rows at a different price.
  // frozen_since must be frozenPart[9] (the actual first stuck reading),
  // not frozenPart[7] (what an 8-row-only window would give).
  const frozenPart = makeRows(10, 100, [101, 100.9, 100.8, 100.7, 100.6, 100.5, 100.4, 100.3, 100.2, 100.1]);
  const preFreeze  = makeRows(2, 99, [99.5, 99.4], '2026-12-05T07:30:00Z');
  const rows = [...frozenPart, ...preFreeze];
  const result = checkFrozen(rows);
  assert.equal(result.oracle_frozen, true);
  assert.equal(result.frozen_since, frozenPart[9].observed_at);
});

test('checkFrozen: frozen_since is oldest row when entire history shares the stuck price', () => {
  // All 12 rows have the same kamino_price — freeze predates all available data.
  // Token drifts 1 % so oracle_frozen fires; frozen_since must be rows[11] (oldest).
  const rows = makeRows(12, 100, [101, 100.9, 100.8, 100.7, 100.6, 100.5, 100.4, 100.3, 100.2, 100.1, 100.05, 100]);
  const result = checkFrozen(rows);
  assert.equal(result.oracle_frozen, true);
  assert.equal(result.frozen_since, rows[11].observed_at);
});
