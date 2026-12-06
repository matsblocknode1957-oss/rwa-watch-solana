/* RWA Watch · Solana — dashboard app.js */

const ASSETS    = ['NVDAx', 'SPYx', 'TSLAx', 'QQQx'];
const API_DATA  = '/api/data';
const REFRESH   = 60_000;

// ── State ─────────────────────────────────────────────────────────────────────
let activeAsset = 'NVDAx';
let chartMode   = 'price';   // 'price' | 'gap'
let mainChart   = null;
let lastSeries  = {};

// ── Market hours (NYSE, matches server-side logic) ────────────────────────────
const NYSE_HOLIDAYS = new Set([
  '2026-01-01','2026-01-19','2026-02-16','2026-04-03','2026-05-25',
  '2026-06-19','2026-07-03','2026-09-07','2026-11-26','2026-12-25',
  '2027-01-01','2027-01-18','2027-02-15','2027-03-26','2027-05-31',
  '2027-06-18','2027-07-05','2027-09-06','2027-11-25','2027-12-24',
]);

function isMarketOpen(date) {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/New_York',
    year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit',
    weekday: 'short', hourCycle: 'h23',
  }).formatToParts(date);
  const p = Object.fromEntries(parts.map(x => [x.type, x.value]));
  if (p.weekday === 'Sat' || p.weekday === 'Sun') return false;
  if (NYSE_HOLIDAYS.has(`${p.year}-${p.month}-${p.day}`)) return false;
  const mins = parseInt(p.hour, 10) * 60 + parseInt(p.minute, 10);
  return mins >= 9 * 60 + 30 && mins < 16 * 60;
}

// ── Formatting ────────────────────────────────────────────────────────────────
const MONTHS = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
const DAYS   = ['Sun','Mon','Tue','Wed','Thu','Fri','Sat'];
const pad2 = n => String(n).padStart(2, '0');

function fmt(price) {
  if (price == null) return '—';
  return '$' + Number(price).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function fmtPct(pct) {
  if (pct == null) return '—';
  const n = Number(pct);
  return (n >= 0 ? '+' : '') + n.toFixed(2) + '%';
}

function fmtTime(iso, short = false) {
  if (!iso) return '—';
  const d = new Date(iso);
  const mo = MONTHS[d.getUTCMonth()];
  const da = d.getUTCDate();
  const h  = pad2(d.getUTCHours());
  const m  = pad2(d.getUTCMinutes());
  if (short) {
    const wd = DAYS[d.getUTCDay()];
    return `${wd} ${da} ${mo}, ${h}:${m} UTC`;
  }
  return `${mo} ${da}, ${d.getUTCFullYear()}, ${h}:${m} UTC`;
}

function frozenDuration(frozenSince) {
  if (!frozenSince) return null;
  const ms = Date.now() - new Date(frozenSince);
  const h  = ms / 3_600_000;
  if (h < 1) return Math.round(h * 60) + ' min';
  return h.toFixed(1) + ' h';
}

function durationStr(startIso, endIso) {
  const ms = (endIso === 'open' ? Date.now() : new Date(endIso)) - new Date(startIso);
  const h  = Math.floor(ms / 3_600_000);
  const m  = Math.floor((ms % 3_600_000) / 60_000);
  if (h === 0) return `${m}m`;
  return m === 0 ? `${h}h` : `${h}h ${m}m`;
}

// ── Closed-period shading plugin ──────────────────────────────────────────────
const closedPeriodsPlugin = {
  id: 'closedPeriods',
  beforeDatasetsDraw(chart, _args, opts) {
    const ranges = opts?.ranges;
    if (!ranges?.length) return;
    const { ctx, chartArea, scales } = chart;
    const xs = scales.x;
    if (!xs || !chartArea) return;

    ctx.save();
    let needLabel = true;

    for (const [from, to] of ranges) {
      const x1 = xs.getPixelForValue(from);
      const x2 = xs.getPixelForValue(to);
      if (x2 < chartArea.left || x1 > chartArea.right) continue;
      const cx1 = Math.max(x1, chartArea.left);
      const cx2 = Math.min(x2, chartArea.right);
      if (cx2 <= cx1) continue;

      // Light slate fill — visible against dark navy but not distracting
      ctx.fillStyle = 'rgba(148,163,184,0.11)';
      ctx.fillRect(cx1, chartArea.top, cx2 - cx1, chartArea.height);

      // "US market closed" label in the first block that is wide enough
      if (needLabel) {
        ctx.font = '10px system-ui, sans-serif';
        ctx.textAlign = 'left';
        ctx.textBaseline = 'top';
        const label = 'US market closed';
        const tw = ctx.measureText(label).width;
        if (cx2 - cx1 > tw + 10) {
          ctx.fillStyle = 'rgba(148,163,184,0.5)';
          ctx.fillText(label, cx1 + 5, chartArea.top + 5);
          needLabel = false;
        }
      }
    }

    ctx.restore();
  },
};
if (typeof Chart !== 'undefined') Chart.register(closedPeriodsPlugin);

function getClosedRanges(pts) {
  const ranges = [];
  let start = null;
  for (const pt of pts) {
    const t = new Date(pt.t);
    if (!isMarketOpen(t)) {
      if (start === null) start = t.getTime();
    } else if (start !== null) {
      ranges.push([start, t.getTime()]);
      start = null;
    }
  }
  if (start !== null && pts.length) {
    ranges.push([start, new Date(pts[pts.length - 1].t).getTime()]);
  }
  return ranges;
}

// ── Chart ─────────────────────────────────────────────────────────────────────
function fmtTickMs(ms) {
  const d = new Date(ms);
  return DAYS[d.getUTCDay()] + ' ' + pad2(d.getUTCHours()) + ':' + pad2(d.getUTCMinutes());
}

function fmtTooltipMs(ms) {
  const d = new Date(ms);
  return DAYS[d.getUTCDay()] + ' ' + MONTHS[d.getUTCMonth()] + ' ' + d.getUTCDate() +
         ', ' + pad2(d.getUTCHours()) + ':' + pad2(d.getUTCMinutes()) + ' UTC';
}

function renderChart(seriesData) {
  if (typeof Chart === 'undefined') throw new Error('Chart.js not loaded');
  lastSeries = seriesData;
  const canvas = document.getElementById('main-chart');
  const noData = document.getElementById('chart-no-data');
  const pts = seriesData[activeAsset] || [];

  if (mainChart) { mainChart.destroy(); mainChart = null; }

  if (!pts.length) {
    if (canvas) canvas.style.display = 'none';
    if (noData) noData.hidden = false;
    return;
  }
  if (canvas) canvas.style.display = 'block';
  if (noData) noData.hidden = true;

  const isPrice = chartMode === 'price';
  const ranges  = getClosedRanges(pts);

  const datasets = isPrice
    ? [
        {
          label: 'Token price',
          data: pts.map(p => ({ x: new Date(p.t).getTime(), y: p.token_price })),
          borderColor: '#60a5fa',
          backgroundColor: 'transparent',
          borderWidth: 2,
          pointRadius: 0,
          tension: 0.15,
          spanGaps: true,
        },
        {
          label: 'Oracle (Kamino)',
          data: pts.map(p => ({ x: new Date(p.t).getTime(), y: p.oracle_price })),
          borderColor: '#f97316',
          backgroundColor: 'transparent',
          borderWidth: 2,
          pointRadius: 0,
          tension: 0.15,
          spanGaps: true,
        },
      ]
    : [
        {
          label: 'Gap %',
          data: pts.map(p => ({ x: new Date(p.t).getTime(), y: p.gap_pct })),
          borderColor: '#a78bfa',
          backgroundColor: 'rgba(167,139,250,0.08)',
          fill: true,
          borderWidth: 2,
          pointRadius: 0,
          tension: 0.15,
          spanGaps: true,
        },
      ];

  mainChart = new Chart(canvas, {
    type: 'line',
    data: { datasets },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      animation: false,
      interaction: { mode: 'index', intersect: false },
      scales: {
        x: {
          type: 'linear',
          grid:   { color: 'rgba(255,255,255,0.05)' },
          border: { color: 'rgba(255,255,255,0.08)' },
          ticks: {
            color: '#7a9ab5',
            maxTicksLimit: 7,
            font: { size: 11 },
            callback: v => fmtTickMs(v),
          },
        },
        y: {
          grid:   { color: 'rgba(255,255,255,0.05)' },
          border: { color: 'rgba(255,255,255,0.08)' },
          ticks: {
            color: '#7a9ab5',
            font: { size: 11 },
            callback: v => isPrice ? '$' + Number(v).toFixed(2) : Number(v).toFixed(2) + '%',
          },
        },
      },
      plugins: {
        legend: {
          labels: { color: '#e0e8f0', boxWidth: 14, padding: 16, font: { size: 12 } },
        },
        closedPeriods: { ranges },
        tooltip: {
          backgroundColor: '#172040',
          borderColor: '#1e2d4a',
          borderWidth: 1,
          titleColor: '#7a9ab5',
          bodyColor: '#e0e8f0',
          padding: 10,
          callbacks: {
            title: items => items.length ? fmtTooltipMs(items[0].parsed.x) : '',
            label: ctx => {
              const v = ctx.parsed.y;
              if (v == null) return null;
              return ` ${ctx.dataset.label}: ${isPrice ? '$' + v.toFixed(2) : v.toFixed(2) + '%'}`;
            },
          },
        },
      },
    },
  });
}

// ── Headline ──────────────────────────────────────────────────────────────────
function buildHeadline(latest) {
  if (!latest) return { text: 'Loading data…', cls: '' };
  const entries = Object.entries(latest).filter(([, r]) => r.gap_pct != null);
  if (!entries.length) return { text: 'No data available yet.', cls: '' };

  const [sym, row] = entries.reduce((best, cur) =>
    Math.abs(cur[1].gap_pct) > Math.abs(best[1].gap_pct) ? cur : best
  );

  if (row.oracle_frozen) {
    const dur = frozenDuration(row.frozen_since);
    const sinceStr = row.frozen_since ? ` since ${fmtTime(row.frozen_since, true)}` : '';
    return {
      text: `Kamino's ${sym} price has been frozen at ${fmt(row.oracle_price)}${sinceStr}. ` +
            `Tokens now trade at ${fmt(row.token_price)} (${fmtPct(row.gap_pct)}). ` +
            `The oracle's timestamp looks fresh, but its value hasn't changed` +
            (dur ? ` in ${dur}` : '') + '.',
      cls: 'frozen',
    };
  }
  if (row.verdict === 'DO_NOT_TRUST') {
    const sess = row.market_open ? 'open market' : 'closed market';
    return {
      text: `${sym} shows a ${fmtPct(row.gap_pct)} gap during the ${sess} session — ` +
            `oracle at ${fmt(row.oracle_price)}, tokens trading at ${fmt(row.token_price)}.`,
      cls: 'danger',
    };
  }
  if (row.verdict === 'CAUTION') {
    const sess = row.market_open ? 'open market' : 'closed market';
    return {
      text: `${sym} is approaching caution with a ${fmtPct(row.gap_pct)} gap (${sess}) — ` +
            `oracle ${fmt(row.oracle_price)}, token ${fmt(row.token_price)}.`,
      cls: 'caution',
    };
  }
  const gaps = entries.map(([s, r]) => `${s} ${fmtPct(r.gap_pct)}`).join(' · ');
  return {
    text: `All tracked assets are within normal bounds. Current gaps: ${gaps}.`,
    cls: 'ok',
  };
}

// ── Cards ─────────────────────────────────────────────────────────────────────
function verdictBadge(v) {
  const map = {
    OK:           ['OK',           'badge-ok'],
    CAUTION:      ['CAUTION',      'badge-caution'],
    DO_NOT_TRUST: ['DO NOT TRUST', 'badge-do-not-trust'],
  };
  const [label, cls] = map[v] || [v || '—', ''];
  return `<span class="badge ${cls}">${label}</span>`;
}

function gapClass(pct) {
  if (pct == null) return '';
  if (pct < 0) return 'gap-neg';
  if (pct > 0) return 'gap-pos';
  return 'gap-zero';
}

function renderCards(latest) {
  const el = document.getElementById('cards');
  if (!latest) {
    el.innerHTML = ASSETS.map(() =>
      '<div class="card"><div class="skeleton card-skel"></div></div>'
    ).join('');
    return;
  }
  el.innerHTML = ASSETS.map(sym => {
    const r = latest[sym];
    if (!r) {
      return `<div class="card">
        <div class="card-header"><span class="card-symbol">${sym}</span></div>
        <div style="color:var(--muted);font-size:.82rem;margin-top:.5rem">No data</div>
      </div>`;
    }
    const vc        = (r.verdict || '').toLowerCase().replace(/_/g, '-');
    const frozenHtml = r.oracle_frozen
      ? `<div class="frozen-info">
           <span class="badge badge-frozen">FROZEN</span>
           Since ${fmtTime(r.frozen_since, true)}<br>
           Value unchanged for ${frozenDuration(r.frozen_since) || '?'}
         </div>`
      : '';
    return `
      <div class="card verdict-${vc}">
        <div class="card-header">
          <span class="card-symbol">${sym}</span>
          <span class="card-mkt ${r.market_open ? 'open' : 'closed'}">${r.market_open ? 'Open' : 'Closed'}</span>
        </div>
        <div class="card-price">${fmt(r.token_price)}</div>
        <div class="card-price-label">Token price</div>
        <div class="card-row">
          <span class="card-row-label">Oracle (Kamino)</span>
          <span class="card-row-val">${fmt(r.oracle_price)}</span>
        </div>
        <div class="card-row">
          <span class="card-row-label">Gap</span>
          <span class="card-row-val ${gapClass(r.gap_pct)}">${fmtPct(r.gap_pct)}</span>
        </div>
        <div class="card-row">
          <span class="card-row-label">Verdict</span>
          <span class="card-row-val">${verdictBadge(r.verdict)}</span>
        </div>
        ${frozenHtml}
      </div>`;
  }).join('');
}

// ── Episodes ──────────────────────────────────────────────────────────────────
function renderEpisodes(episodes) {
  const el = document.getElementById('episodes');
  if (!episodes?.length) {
    el.innerHTML = '<div class="no-episodes">No significant episodes in the last 7 days.</div>';
    return;
  }
  const rows = [...episodes].sort((a, b) => new Date(b.start) - new Date(a.start));
  el.innerHTML = `
    <div class="table-wrap">
      <table class="episodes-table">
        <thead>
          <tr>
            <th>Asset</th>
            <th>Start</th>
            <th>End</th>
            <th>Duration</th>
            <th>Peak gap</th>
          </tr>
        </thead>
        <tbody>
          ${rows.map(ep => `
            <tr>
              <td class="ep-symbol">${ep.symbol}</td>
              <td>${fmtTime(ep.start)}</td>
              <td>${ep.end === 'open'
                    ? '<span class="ep-open">Still open</span>'
                    : fmtTime(ep.end)}</td>
              <td>${durationStr(ep.start, ep.end)}</td>
              <td class="ep-peak">${ep.peak_gap != null ? ep.peak_gap.toFixed(2) + '%' : '—'}</td>
            </tr>`).join('')}
        </tbody>
      </table>
    </div>`;
}

// ── Main render ───────────────────────────────────────────────────────────────
function render(data) {
  // Header
  const now = new Date();
  document.getElementById('last-updated').textContent =
    'Updated ' + pad2(now.getUTCHours()) + ':' + pad2(now.getUTCMinutes()) + ':' + pad2(now.getUTCSeconds()) + ' UTC';
  const badge = document.getElementById('market-status');
  const open  = isMarketOpen(now);
  badge.textContent = open ? 'US Market Open' : 'US Market Closed';
  badge.className   = 'market-badge ' + (open ? 'open' : 'closed');

  // Headline, cards, episodes — rendered first so a chart error can't block them
  const { text, cls } = buildHeadline(data?.latest || null);
  const hl = document.getElementById('headline');
  hl.textContent = text;
  hl.className   = 'headline-box' + (cls ? ' ' + cls : '');

  renderCards(data?.latest || null);
  renderEpisodes(data?.episodes || []);

  // Chart last — isolated so errors here don't affect the rest of the page
  try {
    renderChart(data?.series || {});
  } catch (err) {
    console.error('Chart error:', err);
    const noData = document.getElementById('chart-no-data');
    if (noData) { noData.textContent = 'Chart unavailable.'; noData.hidden = false; }
    const canvas = document.getElementById('main-chart');
    if (canvas) canvas.style.display = 'none';
  }
}

// ── Fetch loop ────────────────────────────────────────────────────────────────
async function fetchAndRender() {
  const banner = document.getElementById('error-banner');
  try {
    const res = await fetch(API_DATA);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    if (data.error) throw new Error(data.error);
    render(data);
    banner.hidden = true;
  } catch (err) {
    banner.textContent = `Could not load data: ${err.message}`;
    banner.hidden = false;
  }
  setTimeout(fetchAndRender, REFRESH);
}

// ── Wire up tabs and toggle ───────────────────────────────────────────────────
document.querySelectorAll('.tab').forEach(btn => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('.tab').forEach(b => b.classList.remove('active'));
    btn.classList.add('active');
    activeAsset = btn.dataset.asset;
    renderChart(lastSeries);
  });
});

document.getElementById('toggle-price').addEventListener('click', () => {
  chartMode = 'price';
  document.getElementById('toggle-price').classList.add('active');
  document.getElementById('toggle-gap').classList.remove('active');
  renderChart(lastSeries);
});

document.getElementById('toggle-gap').addEventListener('click', () => {
  chartMode = 'gap';
  document.getElementById('toggle-gap').classList.add('active');
  document.getElementById('toggle-price').classList.remove('active');
  renderChart(lastSeries);
});

// ── Boot ──────────────────────────────────────────────────────────────────────
fetchAndRender();
