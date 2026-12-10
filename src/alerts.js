// src/alerts.js — pure alert logic for Solana RWA Watch

const FOOTER = 'rwa-watch-solana.netlify.app';

function fmtPrice(v) {
  return v != null ? `$${v.toFixed(2)}` : 'n/a';
}

function fmtGap(pct) {
  if (pct == null) return 'n/a';
  const sign = pct >= 0 ? '+' : '';
  return `${sign}${pct.toFixed(2)}%`;
}

function fmtMarket(marketOpen) {
  return marketOpen ? 'open' : 'closed';
}

function fmtDuration(ms) {
  const totalMin = Math.round(ms / 60_000);
  const h = Math.floor(totalMin / 60);
  const m = totalMin % 60;
  return h > 0 ? `${h}h ${m}m` : `${m}m`;
}

function fmtFrozenSince(isoStr) {
  if (!isoStr) return 'unknown';
  return new Date(isoStr).toISOString().slice(0, 16).replace('T', ' ') + ' UTC';
}

function msgFrozen(row) {
  return (
    `🧊 [Solana] ${row.symbol}: Kamino oracle frozen at ${fmtPrice(row.kamino_price)} since ${fmtFrozenSince(row.frozen_since)}. Timestamp still fresh. Tokens ${fmtPrice(row.token_price)} (${fmtGap(row.gap_vs_kamino_pct)}). Market ${fmtMarket(row.market_open)}.\n${FOOTER}`
  );
}

function msgUnfrozen(prevRow, newRow) {
  let duration = '';
  if (prevRow.frozen_since && newRow.observed_at) {
    duration = ` after ${fmtDuration(new Date(newRow.observed_at) - new Date(prevRow.frozen_since))}`;
  }
  return (
    `✅ [Solana] ${newRow.symbol}: Kamino oracle moving again${duration}. Oracle ${fmtPrice(newRow.kamino_price)}, tokens ${fmtPrice(newRow.token_price)} (${fmtGap(newRow.gap_vs_kamino_pct)}).\n${FOOTER}`
  );
}

function msgDoNotTrust(row) {
  return (
    `🔴 [Solana] ${row.symbol}: DO NOT TRUST. Tokens ${fmtGap(row.gap_vs_kamino_pct)} vs Kamino oracle (${fmtPrice(row.token_price)} vs ${fmtPrice(row.kamino_price)}). Market ${fmtMarket(row.market_open)}.\n${FOOTER}`
  );
}

function msgBackInBounds(row) {
  return (
    `🟢 [Solana] ${row.symbol}: back within bounds. Gap ${fmtGap(row.gap_vs_kamino_pct)}.\n${FOOTER}`
  );
}

// Pure: compares prevRow (last saved) to newRow (just collected).
// Returns an array of message strings (may be empty).
// No alert when prevRow is null/undefined — first run for this asset.
export function findAlerts(prevRow, newRow) {
  if (!prevRow) return [];

  const alerts = [];
  const prevFrozen = !!prevRow.oracle_frozen;
  const newFrozen  = !!newRow.oracle_frozen;

  if (!prevFrozen && newFrozen)  alerts.push(msgFrozen(newRow));
  if (prevFrozen  && !newFrozen) alerts.push(msgUnfrozen(prevRow, newRow));

  if (prevRow.verdict !== 'DO_NOT_TRUST' && newRow.verdict === 'DO_NOT_TRUST') {
    alerts.push(msgDoNotTrust(newRow));
  }
  if (prevRow.verdict === 'DO_NOT_TRUST' && newRow.verdict !== 'DO_NOT_TRUST') {
    alerts.push(msgBackInBounds(newRow));
  }

  return alerts;
}
