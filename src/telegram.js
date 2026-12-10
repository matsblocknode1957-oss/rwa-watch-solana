// src/telegram.js — Telegram send helper for Solana RWA Watch
// Env vars: RWA_TELEGRAM_BOT_TOKEN, RWA_TELEGRAM_CHAT_ID (same as cmc-rwa-watch)
// Set TELEGRAM_DRY_RUN=1 to print instead of sending.

export async function sendAlert(text) {
  if (process.env.TELEGRAM_DRY_RUN === '1') {
    console.log(`[telegram DRY RUN]\n${text}`);
    return;
  }

  const token  = process.env.RWA_TELEGRAM_BOT_TOKEN;
  const chatId = process.env.RWA_TELEGRAM_CHAT_ID;
  if (!token || !chatId) {
    console.log('telegram: not configured, skipping');
    return;
  }

  try {
    const res = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
      method:  'POST',
      headers: { 'Content-Type': 'application/json' },
      body:    JSON.stringify({ chat_id: chatId, text, parse_mode: 'HTML', disable_web_page_preview: true }),
      signal:  AbortSignal.timeout(10_000),
    });
    if (!res.ok) {
      const body = await res.text().catch(() => '');
      console.error(`[telegram] send failed HTTP ${res.status}: ${body.slice(0, 120)}`);
    }
  } catch (err) {
    console.error(`[telegram] send error: ${err.message}`);
  }
}
