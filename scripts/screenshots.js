// Capture three screenshots of the live dashboard.
// Usage: node scripts/screenshots.js
import { chromium } from 'playwright';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const OUT = path.join(__dirname, '..', 'docs', 'screenshots');
const URL = 'https://rwa-watch-solana.netlify.app';

fs.mkdirSync(OUT, { recursive: true });

(async () => {
  const browser = await chromium.launch({ headless: true });
  const page    = await browser.newPage();
  await page.setViewportSize({ width: 1440, height: 900 });

  console.log(`Loading ${URL} …`);
  await page.goto(URL, { waitUntil: 'networkidle', timeout: 30_000 });

  // Wait for data to arrive and Chart.js to finish its first draw
  await page.waitForSelector('#cards .card .card-price', { timeout: 20_000 });
  await page.waitForFunction(() => {
    const canvas = document.getElementById('main-chart');
    return canvas && canvas.style.display !== 'none';
  }, { timeout: 10_000 });
  await page.waitForTimeout(1500);

  // ── 01-cards.png: headline + asset cards ─────────────────────────────────
  await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
  await page.waitForTimeout(300);
  await page.screenshot({ path: path.join(OUT, '01-cards.png') });
  console.log('  ✓ 01-cards.png');

  // ── 02-nvdax-chart.png: chart section (NVDAx tab is active by default) ───
  await page.evaluate(() => {
    document.querySelector('.chart-wrap')
      .closest('section')
      .scrollIntoView({ behavior: 'instant', block: 'start' });
  });
  await page.waitForTimeout(600); // allow plugin to redraw after scroll
  await page.screenshot({ path: path.join(OUT, '02-nvdax-chart.png') });
  console.log('  ✓ 02-nvdax-chart.png');

  // ── 03-episodes.png: episodes table ──────────────────────────────────────
  await page.evaluate(() => {
    document.getElementById('episodes')
      .closest('section')
      .scrollIntoView({ behavior: 'instant', block: 'start' });
  });
  await page.waitForTimeout(300);
  await page.screenshot({ path: path.join(OUT, '03-episodes.png') });
  console.log('  ✓ 03-episodes.png');

  await browser.close();
  console.log('\nSaved to', OUT);
})().catch(err => {
  console.error('Error:', err.message);
  process.exit(1);
});
