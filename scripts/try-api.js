// Local handler test — calls the two Netlify function handlers directly.
// Run: node scripts/try-api.js
// Requires .env with SUPABASE_URL and SUPABASE_ANON_KEY.
import 'dotenv/config';
import { handler as checkHandler } from '../netlify/functions/check.js';
import { handler as dataHandler }  from '../netlify/functions/data.js';

const fakeEvent = (qs = {}) => ({
  httpMethod: 'GET',
  queryStringParameters: qs,
  headers: {},
});

// ── /api/check ────────────────────────────────────────────────────────────────
console.log('\n=== /api/check?asset=NVDAx ===');
const checkRes = await checkHandler(fakeEvent({ asset: 'NVDAx' }));
console.log('Status:', checkRes.statusCode);
console.log(JSON.stringify(JSON.parse(checkRes.body), null, 2));

console.log('\n=== /api/check?asset=NVDA (without x) ===');
const checkNoX = await checkHandler(fakeEvent({ asset: 'NVDA' }));
console.log('Status:', checkNoX.statusCode);
console.log(JSON.stringify(JSON.parse(checkNoX.body), null, 2));

console.log('\n=== /api/check?asset=UNKNOWN (should 400) ===');
const checkBad = await checkHandler(fakeEvent({ asset: 'UNKNOWN' }));
console.log('Status:', checkBad.statusCode);
console.log(JSON.parse(checkBad.body));

// ── /api/data ─────────────────────────────────────────────────────────────────
console.log('\n=== /api/data ===');
const dataRes = await dataHandler(fakeEvent());
console.log('Status:', dataRes.statusCode);
const dataBody = JSON.parse(dataRes.body);
if (dataBody.error) {
  console.error('Error:', dataBody.error);
} else {
  console.log('latest symbols:', Object.keys(dataBody.latest ?? {}));
  for (const [sym, row] of Object.entries(dataBody.latest ?? {})) {
    console.log(` ${sym}: verdict=${row.verdict}  gap=${row.gap_pct}%  frozen=${row.oracle_frozen}`);
  }
  const seriesCounts = Object.fromEntries(
    Object.entries(dataBody.series ?? {}).map(([k, v]) => [k, v.length])
  );
  console.log('series row counts:', seriesCounts);
  console.log('episodes:', dataBody.episodes);
  console.log('note:', dataBody.note);
}
