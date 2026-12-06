// Headless browser test for the dashboard.
// Usage: node tests/dashboard.browser.js
import { chromium } from 'playwright';
import { createServer } from './dashboard-test-server.js';

const PORT = 9876;
const URL  = `http://127.0.0.1:${PORT}/`;

let server;
let browser;
let pass = 0;
let fail = 0;

function ok(label, cond) {
  if (cond) { console.log(`  PASS  ${label}`); pass++; }
  else       { console.error(`  FAIL  ${label}`); fail++; }
}

(async () => {
  server  = await createServer(PORT);
  browser = await chromium.launch({ headless: true });
  const page = await browser.newPage();

  const consoleErrors = [];
  page.on('console', msg => {
    if (msg.type() === 'error') consoleErrors.push(msg.text());
  });
  page.on('pageerror', err => consoleErrors.push(err.message));

  console.log(`\nLoading ${URL} …`);
  await page.goto(URL, { waitUntil: 'networkidle' });

  // Give JS time to fetch /api/data and render
  await page.waitForTimeout(2000);

  // ── 1. No fatal console errors ──────────────────────────────────────────────
  const badErrors = consoleErrors.filter(e => !e.includes('favicon'));
  ok('No console errors', badErrors.length === 0);
  if (badErrors.length) badErrors.forEach(e => console.error('    →', e));

  // ── 2. Headline has real content (not spinner / "Loading") ──────────────────
  const hlText = await page.$eval('#headline', el => el.textContent.trim());
  ok('Headline is populated', hlText.length > 10 && !hlText.includes('Loading data'));

  // ── 3. All four asset cards rendered ───────────────────────────────────────
  const cardCount = await page.$$eval('#cards .card', els => els.length);
  ok('Four asset cards rendered', cardCount === 4);

  // ── 4. Card prices are real numbers (not "—") ──────────────────────────────
  const firstPrice = await page.$eval('#cards .card .card-price', el => el.textContent.trim());
  ok('First card shows a price', firstPrice.startsWith('$'));

  // ── 5. Episodes not stuck on "Loading…" ────────────────────────────────────
  const epText = await page.$eval('#episodes', el => el.textContent.trim());
  ok('Episodes rendered (not loading)', !epText.includes('Loading'));

  // ── 6. Canvas is visible (chart rendered, not display:none) ────────────────
  const canvasVisible = await page.$eval('#main-chart', el => el.style.display !== 'none');
  ok('Chart canvas is visible', canvasVisible);

  // ── 7. Chart-no-data overlay: hidden attribute is set ─────────────────────
  const noDataHidden = await page.$eval('#chart-no-data', el => el.hidden);
  ok('Chart-no-data overlay: hidden attr set', noDataHidden);

  // ── 8. Chart-no-data overlay: not visually shown (computed style) ──────────
  //   Verifies [hidden] { display: none !important } beats display:flex on the class.
  const noDataInvisible = await page.$eval('#chart-no-data', el =>
    window.getComputedStyle(el).display === 'none'
  );
  ok('Chart-no-data overlay: not visible (computed style)', noDataInvisible);

  // ── 10. No "date adapter" error in console ─────────────────────────────────
  const adapterErr = consoleErrors.some(e => e.toLowerCase().includes('date adapter') || e.toLowerCase().includes('not implemented'));
  ok('No date-adapter error', !adapterErr);

  await browser.close();
  server.close();

  console.log(`\n${pass} passed, ${fail} failed\n`);
  process.exit(fail > 0 ? 1 : 0);
})().catch(err => {
  console.error('Test runner error:', err);
  browser?.close();
  server?.close();
  process.exit(1);
});
