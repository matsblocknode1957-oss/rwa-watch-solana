import { test } from 'node:test';
import assert from 'node:assert/strict';
import { findAlerts } from '../src/alerts.js';

const FOOTER = 'rwa-watch-solana.netlify.app';

// A healthy baseline row (oracle fine, OK verdict, market closed).
const BASE = {
  symbol:            'NVDAx',
  kamino_price:      100.00,
  token_price:       100.50,
  gap_vs_kamino_pct: 0.50,
  market_open:       false,
  observed_at:       '2026-12-10T12:00:00Z',
  oracle_frozen:     false,
  frozen_since:      null,
  verdict:           'OK',
};

// ── No-alert cases ────────────────────────────────────────────────────────────

test('no alert on first run (prevRow = null)', () => {
  assert.deepEqual(findAlerts(null, BASE), []);
});

test('no alert when nothing changed', () => {
  assert.deepEqual(findAlerts(BASE, { ...BASE }), []);
});

test('no alert when verdict changes OK → CAUTION', () => {
  const newRow = { ...BASE, verdict: 'CAUTION', gap_vs_kamino_pct: 1.20 };
  assert.deepEqual(findAlerts(BASE, newRow), []);
});

test('no alert when verdict stays CAUTION', () => {
  const prev = { ...BASE, verdict: 'CAUTION' };
  const next = { ...BASE, verdict: 'CAUTION', gap_vs_kamino_pct: 1.80 };
  assert.deepEqual(findAlerts(prev, next), []);
});

test('no alert when verdict changes CAUTION → OK', () => {
  const prev = { ...BASE, verdict: 'CAUTION' };
  assert.deepEqual(findAlerts(prev, BASE), []);
});

// ── Threshold: short overnight freeze fires nothing ───────────────────────────

test('16h overnight freeze: no frozen alert while under 18h threshold', () => {
  // frozen_since 16h before observed_at — normal overnight, should stay silent
  const newRow = { ...BASE, oracle_frozen: true, frozen_since: '2026-12-09T20:00:00Z' };
  assert.deepEqual(findAlerts(BASE, newRow), []);
});

test('16h overnight unfreeze: no moving-again alert', () => {
  const prevRow = { ...BASE, oracle_frozen: true, frozen_since: '2026-12-09T20:00:00Z' };
  const newRow  = { ...BASE, oracle_frozen: false, frozen_since: null };
  assert.deepEqual(findAlerts(prevRow, newRow), []);
});

test('crossing 18h threshold sends exactly one frozen alert', () => {
  // prevRow: 17h frozen (just under threshold)
  const prevRow = { ...BASE, oracle_frozen: true, frozen_since: '2026-12-09T18:00:00Z', observed_at: '2026-12-10T11:00:00Z' };
  // newRow: 18h frozen (at threshold)
  const newRow  = { ...BASE, oracle_frozen: true, frozen_since: '2026-12-09T18:00:00Z' };
  const msgs = findAlerts(prevRow, newRow);
  assert.equal(msgs.length, 1);
  assert.ok(msgs[0].includes('🧊'),                          'frozen emoji');
  assert.ok(msgs[0].includes('18h 0m'),                     'duration');
  assert.ok(msgs[0].includes('longer than a normal overnight'), 'threshold phrase');
  assert.ok(msgs[0].endsWith(FOOTER),                        'footer');
});

test('no duplicate frozen alert while freeze stays above threshold', () => {
  // Both rows are frozen >= 18h — threshold already crossed, no second alert
  const frozenSince = '2026-12-09T18:00:00Z';
  const prevRow = { ...BASE, oracle_frozen: true, frozen_since: frozenSince };
  const newRow  = { ...BASE, oracle_frozen: true, frozen_since: frozenSince, observed_at: '2026-12-10T13:00:00Z' };
  assert.deepEqual(findAlerts(prevRow, newRow), []);
});

test('unfreezing after 47h sends exactly one moving-again alert', () => {
  const prevRow = { ...BASE, oracle_frozen: true, frozen_since: '2026-12-08T13:00:00Z' };
  const newRow  = { ...BASE, oracle_frozen: false, frozen_since: null };
  const msgs = findAlerts(prevRow, newRow);
  assert.equal(msgs.length, 1);
  assert.ok(msgs[0].includes('✅'),            'unfrozen emoji');
  assert.ok(msgs[0].includes('moving again'), 'moving again phrase');
  assert.ok(msgs[0].includes('after 47h 0m'), 'duration');
  assert.ok(msgs[0].endsWith(FOOTER),         'footer');
});

// ── oracle_frozen: frozen alert content ──────────────────────────────────────

test('frozen alert content is correct (18h freeze)', () => {
  // frozen_since 18h before BASE.observed_at
  const newRow = {
    ...BASE,
    oracle_frozen:     true,
    frozen_since:      '2026-12-09T18:00:00Z',
    kamino_price:      100.00,
    token_price:       101.20,
    gap_vs_kamino_pct: 1.20,
    market_open:       true,
  };
  const [msg] = findAlerts(BASE, newRow);
  assert.ok(msg.includes('🧊 [Solana] NVDAx'),              'emoji + asset');
  assert.ok(msg.includes('frozen for 18h 0m'),              'duration');
  assert.ok(msg.includes('since 2026-12-09 18:00 UTC'),     'frozen_since formatted');
  assert.ok(msg.includes('longer than a normal overnight'), 'threshold phrase');
  assert.ok(msg.includes('Timestamp still fresh'),          'fresh phrase');
  assert.ok(msg.includes('Oracle $100.00'),                 'oracle price');
  assert.ok(msg.includes('$101.20'),                        'token price');
  assert.ok(msg.includes('+1.20%'),                         'gap');
  assert.ok(msg.includes('Market open'),                    'market state');
  assert.ok(msg.endsWith(FOOTER),                           'footer');
});

test('frozen alert: market closed shows "Market closed"', () => {
  const newRow = { ...BASE, oracle_frozen: true, frozen_since: '2026-12-09T18:00:00Z', market_open: false };
  const [msg] = findAlerts(BASE, newRow);
  assert.ok(msg.includes('Market closed'));
});

test('frozen alert: negative gap has minus sign', () => {
  const newRow = { ...BASE, oracle_frozen: true, frozen_since: '2026-12-09T18:00:00Z', gap_vs_kamino_pct: -2.50 };
  const [msg] = findAlerts(BASE, newRow);
  assert.ok(msg.includes('-2.50%'));
});

// ── oracle_frozen: moving-again alert content ─────────────────────────────────

test('moving-again alert content is correct', () => {
  // prevRow frozen for 18h (threshold met)
  const prevRow = { ...BASE, oracle_frozen: true, frozen_since: '2026-12-09T18:00:00Z' };
  const newRow  = { ...BASE, oracle_frozen: false, frozen_since: null, kamino_price: 101.00, token_price: 100.80, gap_vs_kamino_pct: -0.20 };
  const [msg]   = findAlerts(prevRow, newRow);
  assert.ok(msg.includes('✅ [Solana] NVDAx'),  'emoji + asset');
  assert.ok(msg.includes('moving again'),        'moving again phrase');
  assert.ok(msg.includes('$101.00'),             'oracle price');
  assert.ok(msg.includes('$100.80'),             'token price');
  assert.ok(msg.includes('-0.20%'),              'gap');
  assert.ok(msg.endsWith(FOOTER),               'footer');
});

test('moving-again message includes duration 18h 30m', () => {
  const prevRow = { ...BASE, oracle_frozen: true, frozen_since: '2026-12-09T18:00:00Z' };
  const newRow  = { ...BASE, oracle_frozen: false, frozen_since: null, observed_at: '2026-12-10T12:30:00Z' };
  const [msg]   = findAlerts(prevRow, newRow);
  assert.ok(msg.includes('after 18h 30m'), `expected '18h 30m' in: ${msg}`);
});

test('moving-again duration: exactly 18h shows "18h 0m"', () => {
  const prevRow = { ...BASE, oracle_frozen: true, frozen_since: '2026-12-09T18:00:00Z' };
  const newRow  = { ...BASE, oracle_frozen: false, frozen_since: null, observed_at: '2026-12-10T12:00:00Z' };
  const [msg]   = findAlerts(prevRow, newRow);
  assert.ok(msg.includes('after 18h 0m'), `expected '18h 0m' in: ${msg}`);
});

test('moving-again duration: 19h 30m shows "19h 30m"', () => {
  const prevRow = { ...BASE, oracle_frozen: true, frozen_since: '2026-12-09T16:30:00Z' };
  const newRow  = { ...BASE, oracle_frozen: false, frozen_since: null, observed_at: '2026-12-10T12:00:00Z' };
  const [msg]   = findAlerts(prevRow, newRow);
  assert.ok(msg.includes('after 19h 30m'), `expected '19h 30m' in: ${msg}`);
});

test('moving-again duration: 20h 0m shows "20h 0m"', () => {
  const prevRow = { ...BASE, oracle_frozen: true, frozen_since: '2026-12-09T16:00:00Z' };
  const newRow  = { ...BASE, oracle_frozen: false, frozen_since: null, observed_at: '2026-12-10T12:00:00Z' };
  const [msg]   = findAlerts(prevRow, newRow);
  assert.ok(msg.includes('after 20h 0m'), `expected '20h 0m' in: ${msg}`);
});

// ── verdict becomes DO_NOT_TRUST ──────────────────────────────────────────────

test('verdict OK→DO_NOT_TRUST fires DO_NOT_TRUST alert', () => {
  const newRow = { ...BASE, verdict: 'DO_NOT_TRUST', gap_vs_kamino_pct: 2.50, market_open: true };
  const [msg]  = findAlerts(BASE, newRow);
  assert.ok(msg.includes('🔴 [Solana] NVDAx'), 'emoji + asset');
  assert.ok(msg.includes('DO NOT TRUST'),       'verdict phrase');
  assert.ok(msg.includes('+2.50%'),             'gap');
  assert.ok(msg.includes('Market open'),        'market state');
  assert.ok(msg.endsWith(FOOTER),               'footer');
});

test('verdict CAUTION→DO_NOT_TRUST fires alert', () => {
  const prevRow = { ...BASE, verdict: 'CAUTION' };
  const newRow  = { ...BASE, verdict: 'DO_NOT_TRUST', gap_vs_kamino_pct: -3.10, market_open: false };
  const [msg]   = findAlerts(prevRow, newRow);
  assert.ok(msg.includes('DO NOT TRUST'));
  assert.ok(msg.includes('-3.10%'));
  assert.ok(msg.includes('Market closed'));
});

test('DO_NOT_TRUST alert contains both token and oracle price', () => {
  const newRow = { ...BASE, verdict: 'DO_NOT_TRUST', token_price: 95.00, kamino_price: 100.00, gap_vs_kamino_pct: -5.00 };
  const [msg]  = findAlerts(BASE, newRow);
  assert.ok(msg.includes('$95.00'));
  assert.ok(msg.includes('$100.00'));
});

// ── verdict leaves DO_NOT_TRUST ───────────────────────────────────────────────

test('verdict DO_NOT_TRUST→OK fires back-in-bounds alert', () => {
  const prevRow = { ...BASE, verdict: 'DO_NOT_TRUST' };
  const newRow  = { ...BASE, verdict: 'OK', gap_vs_kamino_pct: 0.30 };
  const [msg]   = findAlerts(prevRow, newRow);
  assert.ok(msg.includes('🟢 [Solana] NVDAx'),   'emoji + asset');
  assert.ok(msg.includes('back within bounds'),   'bounds phrase');
  assert.ok(msg.includes('+0.30%'),               'gap');
  assert.ok(msg.endsWith(FOOTER),                 'footer');
});

test('verdict DO_NOT_TRUST→CAUTION fires back-in-bounds alert', () => {
  const prevRow = { ...BASE, verdict: 'DO_NOT_TRUST' };
  const newRow  = { ...BASE, verdict: 'CAUTION', gap_vs_kamino_pct: 1.20 };
  const [msg]   = findAlerts(prevRow, newRow);
  assert.ok(msg.includes('back within bounds'));
  assert.ok(msg.includes('+1.20%'));
});

// ── Multiple alerts in one run ────────────────────────────────────────────────

test('oracle_frozen and DO_NOT_TRUST can both fire in one run', () => {
  // frozen_since 18h before observed_at so the threshold is met
  const prevRow = { ...BASE, oracle_frozen: false, verdict: 'OK' };
  const newRow  = { ...BASE, oracle_frozen: true, frozen_since: '2026-12-09T18:00:00Z', verdict: 'DO_NOT_TRUST', gap_vs_kamino_pct: 2.80 };
  const msgs    = findAlerts(prevRow, newRow);
  assert.equal(msgs.length, 2);
  assert.ok(msgs.some(m => m.includes('🧊')), 'frozen alert present');
  assert.ok(msgs.some(m => m.includes('🔴')), 'DO_NOT_TRUST alert present');
});

test('oracle unfrozen and back-in-bounds can both fire in one run', () => {
  // prevRow frozen for 18h so moving-again alert fires
  const prevRow = { ...BASE, oracle_frozen: true, frozen_since: '2026-12-09T18:00:00Z', verdict: 'DO_NOT_TRUST' };
  const newRow  = { ...BASE, oracle_frozen: false, frozen_since: null, verdict: 'OK' };
  const msgs    = findAlerts(prevRow, newRow);
  assert.equal(msgs.length, 2);
  assert.ok(msgs.some(m => m.includes('✅')), 'unfrozen alert present');
  assert.ok(msgs.some(m => m.includes('🟢')), 'back-in-bounds alert present');
});

// ── Every message ends with the footer ───────────────────────────────────────

test('all four alert types end with footer', () => {
  // frozen_since 18h before observed_at so both frozen and unfrozen alerts fire
  const frozenNew  = { ...BASE, oracle_frozen: true, frozen_since: '2026-12-09T18:00:00Z' };
  const frozenPrev = { ...BASE, oracle_frozen: true, frozen_since: '2026-12-09T18:00:00Z' };
  const cases = [
    findAlerts(BASE,                                   frozenNew)[0],
    findAlerts(frozenPrev,                             BASE)[0],
    findAlerts(BASE,                                   { ...BASE, verdict: 'DO_NOT_TRUST' })[0],
    findAlerts({ ...BASE, verdict: 'DO_NOT_TRUST' },   BASE)[0],
  ];
  for (const msg of cases) {
    assert.ok(msg != null,          'expected a message');
    assert.ok(msg.endsWith(FOOTER), `footer missing:\n${msg}`);
  }
});
