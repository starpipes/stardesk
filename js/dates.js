// Date helpers. Dates are stored as 'YYYY-MM-DD' (local) and times as 'HH:MM' (24 h).
export const pad = n => String(n).padStart(2, '0');
export const DOW_S = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
export const DOW_L = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
export const MON_S = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
export const MON_L = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

export const ymd = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const hmOf = d => `${pad(d.getHours())}:${pad(d.getMinutes())}`;
export function parseYmd(s) { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); }
export const todayYmd = () => ymd(new Date());
export function addDays(s, n) { const d = parseYmd(s); d.setDate(d.getDate() + n); return ymd(d); }
export function addMonths(s, n, anchorDay) {
  const d = parseYmd(s);
  const day = anchorDay || d.getDate();
  const t = new Date(d.getFullYear(), d.getMonth() + n, 1);
  const last = new Date(t.getFullYear(), t.getMonth() + 1, 0).getDate();
  t.setDate(Math.min(day, last));
  return ymd(t);
}
export const dowOf = s => parseYmd(s).getDay();
export const startOfWeek = s => addDays(s, -((dowOf(s) + 6) % 7));
export const diffDays = (a, b) => Math.round((parseYmd(b) - parseYmd(a)) / 86400000);
export function combine(s, hm) {
  const d = parseYmd(s);
  if (hm) { const [h, m] = hm.split(':').map(Number); d.setHours(h, m, 0, 0); }
  return d;
}
export function fmtTime(hm) {
  if (!hm) return '';
  const [h, m] = hm.split(':').map(Number);
  return `${h % 12 || 12}:${pad(m)} ${h >= 12 ? 'PM' : 'AM'}`;
}
export function fmtDate(s) {
  const d = parseYmd(s);
  const out = `${DOW_S[d.getDay()]}, ${d.getDate()} ${MON_S[d.getMonth()]}`;
  return d.getFullYear() === new Date().getFullYear() ? out : `${out} ${d.getFullYear()}`;
}
// "14 Dec", or "14 Dec 2027" outside this year
export function dm(s) {
  if (!s) return '';
  const d = parseYmd(s);
  const out = `${d.getDate()} ${MON_S[d.getMonth()]}`;
  return d.getFullYear() === new Date().getFullYear() ? out : `${out} ${d.getFullYear()}`;
}
// "14 Dec 2026" always with the year
export const dmy = s => { if (!s) return ''; const d = parseYmd(s); return `${d.getDate()} ${MON_S[d.getMonth()]} ${d.getFullYear()}`; };
// "14-12-2026", as on Indian forms
export const dmyNum = s => (s ? `${s.slice(8, 10)}-${s.slice(5, 7)}-${s.slice(0, 4)}` : '');
export function longDate(s) { const d = parseYmd(s); return `${DOW_L[d.getDay()]}, ${d.getDate()} ${MON_L[d.getMonth()]}`; }
export function relDay(s) {
  const n = diffDays(todayYmd(), s);
  if (n === 0) return 'Today';
  if (n === 1) return 'Tomorrow';
  if (n === -1) return 'Yesterday';
  return fmtDate(s);
}
export const fmtWhen = d => `${relDay(ymd(d))}, ${fmtTime(hmOf(d))}`;
export function greeting(d = new Date()) { const h = d.getHours(); return h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening'; }
export const toLocalInput = d => `${ymd(d)}T${hmOf(d)}`;
export function fromLocalInput(v) {
  if (!v) return null;
  const [a, b] = v.split('T');
  return a ? combine(a, (b || '09:00').slice(0, 5)) : null;
}
export function ago(iso) {
  const s = (Date.now() - Date.parse(iso)) / 1000;
  if (s < 60) return 'just now';
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`;
  return fmtDate(ymd(new Date(iso)));
}
export const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;

// ---------- quick add: "Call SBI tomorrow 3pm !high" ----------
const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const DAYS = { sun: 0, mon: 1, tue: 2, wed: 3, thu: 4, fri: 5, sat: 6 };
const MON_RE = '(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\\.?';

function mkDate(day, mon, yearStr, base) {
  if (mon < 0 || mon > 11 || day < 1 || day > 31) return null;
  const by = parseYmd(base).getFullYear();
  const year = yearStr ? (yearStr.length === 2 ? 2000 + +yearStr : +yearStr) : by;
  const d = new Date(year, mon, day);
  if (d.getMonth() !== mon) return null;
  if (!yearStr && ymd(d) < base) d.setFullYear(year + 1);
  return ymd(d);
}

export function parseQuick(input, base = todayYmd()) {
  let s = ` ${input} `;
  let date = null, time = null, priority = null, m;
  const cut = mm => { s = s.slice(0, mm.index) + ' ' + s.slice(mm.index + mm[0].length); };

  // Two levels: "!" or "urgent" makes it High; anything else is normal.
  if ((m = s.match(/\s(?:!high|!h|!!|!|urgent|important)(?=\s)/i))) { priority = 'high'; cut(m); }
  else if ((m = s.match(/^\s!+(?=\S)/))) { priority = 'high'; cut(m); }
  else if ((m = s.match(/\s(?:!medium|!med|!m|!low|!l|!normal|!n)(?=\s)/i))) { cut(m); }

  if ((m = s.match(/\s(?:at\s+|@\s*)?(\d{1,2})(?:[:.](\d{2}))?\s*(am|pm|a\.m\.|p\.m\.)(?=\s)/i))) {
    const h = +m[1], mi = +(m[2] || 0);
    if (h >= 1 && h <= 12 && mi < 60) { time = `${pad((h % 12) + (/p/i.test(m[3]) ? 12 : 0))}:${pad(mi)}`; cut(m); }
  } else if ((m = s.match(/\s(?:at\s+|@\s*)?([01]?\d|2[0-3]):([0-5]\d)(?=\s)/))) {
    time = `${pad(+m[1])}:${m[2]}`; cut(m);
  } else if ((m = s.match(/\s(?:at\s+)?noon(?=\s)/i))) { time = '12:00'; cut(m); }

  if ((m = s.match(/\s(?:on\s+)?(today|tonight)(?=\s)/i))) {
    date = base; if (/tonight/i.test(m[1]) && !time) time = '20:00'; cut(m);
  } else if ((m = s.match(/\s(?:on\s+)?(tomorrow|tmrw|tmr)(?=\s)/i))) {
    date = addDays(base, 1); cut(m);
  } else if ((m = s.match(/\s(?:on\s+)?next\s+week(?=\s)/i))) {
    date = addDays(startOfWeek(base), 7); cut(m);
  } else if ((m = s.match(/\sin\s+(\d{1,3})\s+(days?|weeks?)(?=\s)/i))) {
    date = addDays(base, +m[1] * (/w/i.test(m[2]) ? 7 : 1)); cut(m);
  } else if ((m = s.match(/\s(?:on\s+)?(next\s+)?(monday|mon|tuesday|tues|tue|wednesday|wed|thursday|thurs|thur|thu|friday|fri|saturday|sat|sunday|sun)(?=\s)/i))) {
    const target = DAYS[m[2].slice(0, 3).toLowerCase()];
    let diff = (target - dowOf(base) + 7) % 7;
    if (m[1] && diff === 0) diff = 7;
    date = addDays(base, diff); cut(m);
  } else if ((m = s.match(new RegExp(`\\s(?:on\\s+)?(\\d{1,2})(?:st|nd|rd|th)?\\s+${MON_RE}(?:\\s+(\\d{4}))?(?=\\s)`, 'i')))) {
    const d = mkDate(+m[1], MONTHS.indexOf(m[2].toLowerCase()), m[3], base); if (d) { date = d; cut(m); }
  } else if ((m = s.match(new RegExp(`\\s(?:on\\s+)?${MON_RE}\\s+(\\d{1,2})(?:st|nd|rd|th)?(?:,?\\s+(\\d{4}))?(?=\\s)`, 'i')))) {
    const d = mkDate(+m[2], MONTHS.indexOf(m[1].toLowerCase()), m[3], base); if (d) { date = d; cut(m); }
  } else if ((m = s.match(/\s(?:on\s+)?(\d{1,2})[/-](\d{1,2})(?:[/-](\d{2,4}))?(?=\s)/))) {
    const d = mkDate(+m[1], +m[2] - 1, m[3], base); if (d) { date = d; cut(m); }
  }

  let title = s.replace(/\s+/g, ' ').trim().replace(/\s+(at|on|by)$/i, '').replace(/^(at|on|by)\s+/i, '').trim();
  if (!title) title = input.trim();
  return { title, date, time, priority };
}
