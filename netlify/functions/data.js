import { createClient } from '@supabase/supabase-js';
import { VALID_SYMBOLS } from '../../lib/assets.js';
import { buildEpisodes } from '../../lib/episodes.js';

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, OPTIONS',
  'Cache-Control': 'public, max-age=60',
  'Content-Type': 'application/json',
};

const SERIES_COLS = 'symbol,token_price,kamino_price,gap_vs_kamino_pct,verdict,oracle_frozen,observed_at';
const LATEST_COLS = 'symbol,token_price,kamino_price,gap_vs_kamino_pct,verdict,oracle_frozen,frozen_since,market_open,observed_at';

export const handler = async (event) => {
  if (event.httpMethod === 'OPTIONS') {
    return { statusCode: 204, headers: CORS, body: '' };
  }

  const SUPABASE_URL = process.env.SUPABASE_URL;
  const SUPABASE_ANON_KEY = process.env.SUPABASE_ANON_KEY;

  if (!SUPABASE_URL || !SUPABASE_ANON_KEY) {
    return {
      statusCode: 500,
      headers: CORS,
      body: JSON.stringify({ error: 'Missing Supabase configuration' }),
    };
  }

  const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
  const since7d = new Date(Date.now() - 7 * 24 * 3600 * 1000).toISOString();

  try {
    const [latestResults, seriesResults] = await Promise.all([
      Promise.all(VALID_SYMBOLS.map(sym =>
        supabase
          .from('rwa_snapshots')
          .select(LATEST_COLS)
          .eq('symbol', sym)
          .order('observed_at', { ascending: false })
          .limit(1)
      )),
      Promise.all(VALID_SYMBOLS.map(sym =>
        supabase
          .from('rwa_snapshots')
          .select(SERIES_COLS)
          .eq('symbol', sym)
          .gte('observed_at', since7d)
          .order('observed_at', { ascending: true })
          .limit(1000)
      )),
    ]);

    const latest = {};
    for (let i = 0; i < VALID_SYMBOLS.length; i++) {
      const sym = VALID_SYMBOLS[i];
      const { data, error } = latestResults[i];
      if (error || !data || !data.length) continue;
      const row = data[0];
      latest[sym] = {
        token_price:  row.token_price    != null ? Number(row.token_price)          : null,
        oracle:       'Kamino Scope (Chainlink Data Streams)',
        oracle_price: row.kamino_price   != null ? Number(row.kamino_price)         : null,
        gap_pct:      row.gap_vs_kamino_pct != null ? Number(row.gap_vs_kamino_pct) : null,
        verdict:      row.verdict,
        oracle_frozen: row.oracle_frozen ?? false,
        frozen_since: row.frozen_since   ?? null,
        market_open:  row.market_open,
        observed_at:  row.observed_at,
      };
    }

    const series = {};
    const episodeRows = [];

    for (let i = 0; i < VALID_SYMBOLS.length; i++) {
      const sym = VALID_SYMBOLS[i];
      const { data, error } = seriesResults[i];
      const rows = !error && data ? data : [];

      series[sym] = rows.map(r => ({
        t:            r.observed_at,
        token_price:  r.token_price  != null ? Number(r.token_price)          : null,
        oracle_price: r.kamino_price != null ? Number(r.kamino_price)         : null,
        gap_pct:      r.gap_vs_kamino_pct != null ? Number(r.gap_vs_kamino_pct) : null,
        verdict:      r.verdict,
        oracle_frozen: r.oracle_frozen ?? false,
      }));

      for (const r of rows) episodeRows.push(r);
    }

    // Derive episodes per symbol from the 7-day series data
    const episodes = [];
    for (const sym of VALID_SYMBOLS) {
      const symRows = episodeRows.filter(r => r.symbol === sym);
      episodes.push(...buildEpisodes(symRows));
    }

    return {
      statusCode: 200,
      headers: CORS,
      body: JSON.stringify({
        latest,
        series,
        episodes,
        note: 'Pyth is not used. Oracle coverage is provided by Kamino Scope (Chainlink Data Streams). Episodes are computed from the last 7 days of data.',
      }),
    };
  } catch (err) {
    return {
      statusCode: 500,
      headers: CORS,
      body: JSON.stringify({ error: err.message }),
    };
  }
};
