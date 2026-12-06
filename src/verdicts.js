// Gap thresholds match the equity rules used in RWA Watch (EVM version).
// Open market: CAUTION >= 1 %, DO_NOT_TRUST >= 2 %.
// Closed market: CAUTION >= 1.5 %, DO_NOT_TRUST >= 3 %.
export function gapVerdict(gapPct, marketOpen) {
  if (gapPct == null) return null;
  const abs = Math.abs(gapPct);
  if (marketOpen) {
    if (abs >= 2)   return 'DO_NOT_TRUST';
    if (abs >= 1)   return 'CAUTION';
  } else {
    if (abs >= 3)   return 'DO_NOT_TRUST';
    if (abs >= 1.5) return 'CAUTION';
  }
  return 'OK';
}

// rows: most-recent first, each { kamino_price, token_price, observed_at }.
// Pass the full available history so frozen_since anchors to the true first
// occurrence of the stuck price, not just the edge of a short recent window.
// Returns { oracle_frozen, frozen_since }.
// Frozen = Kamino price bit-identical for >= 8 consecutive readings while token
// range exceeds 0.5 % over the same window.  Timestamp freshness is not used —
// Kamino's timestamp stays current even when its value is stuck.
export function checkFrozen(recentRows) {
  if (!recentRows || recentRows.length === 0) {
    return { oracle_frozen: false, frozen_since: null };
  }

  const refPrice = recentRows[0].kamino_price;
  if (refPrice == null) return { oracle_frozen: false, frozen_since: null };

  // Count how many consecutive rows from the front share exactly refPrice.
  let streakLen = 0;
  while (streakLen < recentRows.length && recentRows[streakLen].kamino_price === refPrice) {
    streakLen++;
  }

  if (streakLen < 8) return { oracle_frozen: false, frozen_since: null };

  const streak      = recentRows.slice(0, streakLen);
  const tokenPrices = streak.map(r => r.token_price).filter(p => p != null);

  if (tokenPrices.length < 2) return { oracle_frozen: false, frozen_since: null };

  const minP     = Math.min(...tokenPrices);
  const maxP     = Math.max(...tokenPrices);
  const movePct  = (maxP - minP) / minP * 100;

  if (movePct <= 0.5) return { oracle_frozen: false, frozen_since: null };

  return {
    oracle_frozen: true,
    frozen_since:  streak[streak.length - 1].observed_at,  // oldest row in streak
  };
}
