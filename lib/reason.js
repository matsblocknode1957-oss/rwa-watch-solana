// buildReason expects the response-shape object (gap_pct, not gap_vs_kamino_pct).
export function buildReason({ verdict, gap_pct, oracle_frozen, frozen_since, market_open }) {
  if (oracle_frozen) {
    const since = frozen_since ? ` since ${new Date(frozen_since).toUTCString()}` : '';
    return (
      `Kamino Scope oracle price has been frozen${since}; the token price has continued to move. ` +
      `Pyth is not used for this asset — oracle coverage is provided solely by Kamino Scope (Chainlink Data Streams).`
    );
  }

  const session = market_open ? 'open market session' : 'closed market session';
  const sign = gap_pct != null && gap_pct >= 0 ? '+' : '';
  const gapStr = gap_pct != null ? `${sign}${Number(gap_pct).toFixed(2)}%` : 'unknown';

  if (verdict === 'DO_NOT_TRUST') {
    return (
      `Token price deviates ${gapStr} from the Kamino Scope oracle (Chainlink Data Streams) ` +
      `during a ${session}; do not use this token price for settlement. ` +
      `Pyth is not used for this asset.`
    );
  }
  if (verdict === 'CAUTION') {
    return (
      `Token price shows a ${gapStr} gap vs the Kamino Scope oracle (Chainlink Data Streams) ` +
      `during a ${session}; monitor closely. Pyth is not used for this asset.`
    );
  }
  if (verdict === 'OK') {
    return (
      `Token price is within normal bounds of the Kamino Scope oracle (Chainlink Data Streams) ` +
      `with a ${gapStr} gap (${session}). Pyth is not used for this asset.`
    );
  }
  return (
    `Verdict is ${verdict ?? 'unknown'}. ` +
    `Oracle coverage is provided by Kamino Scope (Chainlink Data Streams); Pyth is not used for this asset.`
  );
}
