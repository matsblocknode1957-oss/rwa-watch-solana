import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildEpisodes } from '../lib/episodes.js';
import { buildReason }   from '../lib/reason.js';

// ── buildEpisodes helpers ─────────────────────────────────────────────────────

function row(symbol, verdict, oracle_frozen, gap, observed_at) {
  return { symbol, verdict, oracle_frozen, gap_vs_kamino_pct: gap, observed_at };
}

// ── buildEpisodes ─────────────────────────────────────────────────────────────

test('buildEpisodes: empty input returns []', () => {
  assert.deepEqual(buildEpisodes([]), []);
});

test('buildEpisodes: all OK rows returns []', () => {
  assert.deepEqual(buildEpisodes([
    row('NVDAx', 'OK', false, 0.1, '2026-12-05T10:00:00Z'),
    row('NVDAx', 'OK', false, 0.2, '2026-12-05T10:15:00Z'),
  ]), []);
});

test('buildEpisodes: single DO_NOT_TRUST row is ignored (single-reading blip)', () => {
  const result = buildEpisodes([row('NVDAx', 'DO_NOT_TRUST', false, 2.5, '2026-12-05T10:00:00Z')]);
  assert.deepEqual(result, []);
});

test('buildEpisodes: DO_NOT_TRUST span followed by OK closes episode', () => {
  const rows = [
    row('NVDAx', 'OK',           false, 0.5, '2026-12-05T10:00:00Z'),
    row('NVDAx', 'DO_NOT_TRUST', false, 2.5, '2026-12-05T10:15:00Z'),
    row('NVDAx', 'DO_NOT_TRUST', false, 3.0, '2026-12-05T10:30:00Z'),
    row('NVDAx', 'OK',           false, 0.3, '2026-12-05T10:45:00Z'),
  ];
  assert.deepEqual(buildEpisodes(rows), [{
    symbol: 'NVDAx', start: '2026-12-05T10:15:00Z', end: '2026-12-05T10:30:00Z', peak_gap: 3.0,
  }]);
});

test('buildEpisodes: oracle_frozen triggers episode regardless of verdict', () => {
  const rows = [
    row('NVDAx', 'CAUTION', true,  0.8, '2026-12-05T10:00:00Z'),
    row('NVDAx', 'CAUTION', true,  0.9, '2026-12-05T10:15:00Z'),
    row('NVDAx', 'OK',      false, 0.1, '2026-12-05T10:30:00Z'),
  ];
  assert.deepEqual(buildEpisodes(rows), [{
    symbol: 'NVDAx', start: '2026-12-05T10:00:00Z', end: '2026-12-05T10:15:00Z', peak_gap: 0.9,
  }]);
});

test('buildEpisodes: episode still open at end of data', () => {
  const rows = [
    row('NVDAx', 'OK',           false, 0.5, '2026-12-05T10:00:00Z'),
    row('NVDAx', 'DO_NOT_TRUST', false, 2.1, '2026-12-05T10:15:00Z'),
    row('NVDAx', 'DO_NOT_TRUST', false, 2.8, '2026-12-05T10:30:00Z'),
  ];
  const result = buildEpisodes(rows);
  assert.equal(result.length, 1);
  assert.equal(result[0].end, 'open');
  assert.equal(result[0].peak_gap, 2.8);
});

test('buildEpisodes: single-row blip in middle is ignored, multi-row episode is kept', () => {
  // First "episode" is a 1-row blip → filtered out.
  // Second episode spans 2 rows → kept.
  const rows = [
    row('SPYx', 'DO_NOT_TRUST', false, 2.0, '2026-12-05T08:00:00Z'),
    row('SPYx', 'OK',           false, 0.1, '2026-12-05T08:15:00Z'),
    row('SPYx', 'DO_NOT_TRUST', false, 3.1, '2026-12-05T08:30:00Z'),
    row('SPYx', 'DO_NOT_TRUST', false, 3.5, '2026-12-05T08:45:00Z'),
    row('SPYx', 'OK',           false, 0.2, '2026-12-05T09:00:00Z'),
  ];
  const result = buildEpisodes(rows);
  assert.equal(result.length, 1);
  assert.equal(result[0].peak_gap, 3.5);
  assert.equal(result[0].start, '2026-12-05T08:30:00Z');
  assert.equal(result[0].end,   '2026-12-05T08:45:00Z');
});

test('buildEpisodes: null gap treated as 0', () => {
  const result = buildEpisodes([
    row('NVDAx', 'DO_NOT_TRUST', false, null, '2026-12-05T10:00:00Z'),
    row('NVDAx', 'DO_NOT_TRUST', false, null, '2026-12-05T10:15:00Z'),
  ]);
  assert.equal(result.length, 1);
  assert.equal(result[0].peak_gap, 0);
});

test('buildEpisodes: oracle_frozen + DO_NOT_TRUST picks max gap', () => {
  const rows = [
    row('TSLAx', 'DO_NOT_TRUST', true,  2.0, '2026-12-05T10:00:00Z'),
    row('TSLAx', 'DO_NOT_TRUST', true,  4.5, '2026-12-05T10:15:00Z'),
    row('TSLAx', 'DO_NOT_TRUST', false, 2.1, '2026-12-05T10:30:00Z'),
    row('TSLAx', 'OK',           false, 0.1, '2026-12-05T10:45:00Z'),
  ];
  const result = buildEpisodes(rows);
  assert.equal(result.length, 1);
  assert.equal(result[0].peak_gap, 4.5);
});

test('buildEpisodes: single blip at end of data is not an open episode', () => {
  const rows = [
    row('NVDAx', 'OK',           false, 0.5, '2026-12-05T10:00:00Z'),
    row('NVDAx', 'DO_NOT_TRUST', false, 2.1, '2026-12-05T10:15:00Z'),
  ];
  assert.deepEqual(buildEpisodes(rows), []);
});

test('buildEpisodes: two consecutive bad rows create an open episode', () => {
  const rows = [
    row('NVDAx', 'OK',           false, 0.5, '2026-12-05T10:00:00Z'),
    row('NVDAx', 'DO_NOT_TRUST', false, 2.1, '2026-12-05T10:15:00Z'),
    row('NVDAx', 'DO_NOT_TRUST', false, 2.4, '2026-12-05T10:30:00Z'),
  ];
  const result = buildEpisodes(rows);
  assert.equal(result.length, 1);
  assert.equal(result[0].end, 'open');
  assert.equal(result[0].peak_gap, 2.4);
});

// ── buildReason ───────────────────────────────────────────────────────────────

test('buildReason: oracle_frozen takes priority over verdict', () => {
  const reason = buildReason({
    verdict: 'CAUTION', gap_pct: 0.8, oracle_frozen: true,
    frozen_since: '2026-12-05T09:00:00Z', market_open: true,
  });
  assert.ok(reason.includes('frozen'), `expected "frozen" in: ${reason}`);
  assert.ok(reason.includes('Pyth'),   `expected Pyth note in: ${reason}`);
});

test('buildReason: DO_NOT_TRUST with positive gap', () => {
  const reason = buildReason({
    verdict: 'DO_NOT_TRUST', gap_pct: 2.5, oracle_frozen: false,
    frozen_since: null, market_open: true,
  });
  assert.ok(reason.includes('+2.50%'),       `expected "+2.50%" in: ${reason}`);
  assert.ok(reason.includes('do not use'),   `expected "do not use" in: ${reason}`);
  assert.ok(reason.includes('open market'),  `expected market state in: ${reason}`);
});

test('buildReason: DO_NOT_TRUST with negative gap', () => {
  const reason = buildReason({
    verdict: 'DO_NOT_TRUST', gap_pct: -3.1, oracle_frozen: false,
    frozen_since: null, market_open: false,
  });
  assert.ok(reason.includes('-3.10%'),        `expected "-3.10%" in: ${reason}`);
  assert.ok(reason.includes('closed market'), `expected market state in: ${reason}`);
});

test('buildReason: CAUTION includes gap and monitor language', () => {
  const reason = buildReason({
    verdict: 'CAUTION', gap_pct: -1.5, oracle_frozen: false,
    frozen_since: null, market_open: false,
  });
  assert.ok(reason.includes('-1.50%'),  `expected gap in: ${reason}`);
  assert.ok(reason.includes('monitor'), `expected "monitor" in: ${reason}`);
});

test('buildReason: OK returns within-normal-bounds language', () => {
  const reason = buildReason({
    verdict: 'OK', gap_pct: 0.3, oracle_frozen: false,
    frozen_since: null, market_open: true,
  });
  assert.ok(reason.toLowerCase().includes('normal'), `expected "normal" in: ${reason}`);
});

test('buildReason: every verdict notes Pyth not used', () => {
  for (const verdict of ['OK', 'CAUTION', 'DO_NOT_TRUST']) {
    const reason = buildReason({ verdict, gap_pct: 0.5, oracle_frozen: false, frozen_since: null, market_open: true });
    assert.ok(reason.includes('Pyth'), `${verdict}: expected "Pyth" in: ${reason}`);
  }
});

test('buildReason: oracle_frozen with no frozen_since still mentions frozen', () => {
  const reason = buildReason({
    verdict: 'CAUTION', gap_pct: 1.0, oracle_frozen: true,
    frozen_since: null, market_open: false,
  });
  assert.ok(reason.includes('frozen'));
});
