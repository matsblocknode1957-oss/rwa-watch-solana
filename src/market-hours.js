// NYSE regular session: Mon–Fri 09:30–16:00 America/New_York, excluding US holidays.
// Holiday list covers 2026 and 2027; extend as needed.
const NYSE_HOLIDAYS = new Set([
  // 2026
  '2026-01-01', // New Year's Day
  '2026-01-19', // MLK Day (3rd Mon Jan)
  '2026-02-16', // Presidents Day (3rd Mon Feb)
  '2026-04-03', // Good Friday (Easter Apr 5)
  '2026-05-25', // Memorial Day (last Mon May)
  '2026-06-19', // Juneteenth
  '2026-07-03', // Independence Day observed (Jul 4 = Sat)
  '2026-09-07', // Labor Day (1st Mon Sep)
  '2026-11-26', // Thanksgiving (4th Thu Nov)
  '2026-12-25', // Christmas

  // 2027
  '2027-01-01', // New Year's Day
  '2027-01-18', // MLK Day
  '2027-02-15', // Presidents Day
  '2027-03-26', // Good Friday (Easter Mar 28)
  '2027-05-31', // Memorial Day
  '2027-06-18', // Juneteenth observed (Jun 19 = Sat)
  '2027-07-05', // Independence Day observed (Jul 4 = Sun)
  '2027-09-06', // Labor Day
  '2027-11-25', // Thanksgiving
  '2027-12-24', // Christmas observed (Dec 25 = Sat)
]);

export function isMarketOpen(now = new Date()) {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/New_York',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    weekday: 'short',
    hourCycle: 'h23',
  }).formatToParts(now);

  const p = Object.fromEntries(parts.map(x => [x.type, x.value]));
  const dateStr = `${p.year}-${p.month}-${p.day}`;
  const weekday = p.weekday; // 'Mon'–'Sun' in en-US locale

  if (weekday === 'Sat' || weekday === 'Sun') return false;
  if (NYSE_HOLIDAYS.has(dateStr)) return false;

  const minuteOfDay = parseInt(p.hour, 10) * 60 + parseInt(p.minute, 10);
  return minuteOfDay >= 9 * 60 + 30 && minuteOfDay < 16 * 60;
}
