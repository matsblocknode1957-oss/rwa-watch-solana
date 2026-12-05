import { createClient } from '@supabase/supabase-js';
import { VALID_SYMBOLS, normalizeAsset } from '../../lib/assets.js';
import { buildReason } from '../../lib/reason.js';

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, OPTIONS',
  'Cache-Control': 'public, max-age=60',
  'Content-Type': 'application/json',
};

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

  const rawAsset = event.queryStringParameters?.asset ?? null;
  if (!rawAsset) {
    return {
      statusCode: 400,
      headers: CORS,
      body: JSON.stringify({ error: 'Missing required parameter: asset', valid_assets: VALID_SYMBOLS }),
    };
  }

  const symbol = normalizeAsset(rawAsset);
  if (!symbol) {
    return {
      statusCode: 400,
      headers: CORS,
      body: JSON.stringify({
        error: `Unknown asset "${rawAsset}". Valid assets: ${VALID_SYMBOLS.join(', ')} (also accepted without the x suffix, e.g. NVDA).`,
        valid_assets: VALID_SYMBOLS,
      }),
    };
  }

  const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY);

  try {
    const { data, error } = await supabase
      .from('rwa_snapshots')
      .select('symbol,token_price,kamino_price,gap_vs_kamino_pct,verdict,oracle_frozen,frozen_since,market_open,observed_at')
      .eq('symbol', symbol)
      .order('observed_at', { ascending: false })
      .limit(1);

    if (error) throw error;
    if (!data || !data.length) {
      return {
        statusCode: 404,
        headers: CORS,
        body: JSON.stringify({ error: `No data found for ${symbol}` }),
      };
    }

    const row = data[0];
    const responseObj = {
      asset:          row.symbol,
      token_price:    row.token_price    != null ? Number(row.token_price)          : null,
      oracle:         'Kamino Scope (Chainlink Data Streams)',
      oracle_price:   row.kamino_price   != null ? Number(row.kamino_price)         : null,
      gap_pct:        row.gap_vs_kamino_pct != null ? Number(row.gap_vs_kamino_pct) : null,
      verdict:        row.verdict,
      oracle_frozen:  row.oracle_frozen  ?? false,
      frozen_since:   row.frozen_since   ?? null,
      market_open:    row.market_open,
      observed_at:    row.observed_at,
    };

    return {
      statusCode: 200,
      headers: CORS,
      body: JSON.stringify({
        ...responseObj,
        reason: buildReason(responseObj),
        note: 'Pyth is not used on this endpoint. Oracle coverage is provided by Kamino Scope (Chainlink Data Streams).',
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
