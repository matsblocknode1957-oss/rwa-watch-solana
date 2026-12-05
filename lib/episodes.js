// Build episode spans from a time-ordered (ascending) array of rows for one symbol.
// An episode is a contiguous run where verdict === 'DO_NOT_TRUST' or oracle_frozen === true.
// Returns: [{ symbol, start, end, peak_gap }] where end is an ISO string or "open".
export function buildEpisodes(rows) {
  const episodes = [];
  let current = null;

  for (const row of rows) {
    const active = row.verdict === 'DO_NOT_TRUST' || row.oracle_frozen === true;

    if (active) {
      const absGap = row.gap_vs_kamino_pct != null ? Math.abs(Number(row.gap_vs_kamino_pct)) : 0;
      if (!current) {
        current = { symbol: row.symbol, start: row.observed_at, end: row.observed_at, peak_gap: absGap };
      } else {
        current.end = row.observed_at;
        if (absGap > current.peak_gap) current.peak_gap = absGap;
      }
    } else if (current) {
      episodes.push({ symbol: current.symbol, start: current.start, end: current.end, peak_gap: current.peak_gap });
      current = null;
    }
  }

  if (current) {
    episodes.push({ symbol: current.symbol, start: current.start, end: 'open', peak_gap: current.peak_gap });
  }

  return episodes;
}
