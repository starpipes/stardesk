// Leaves: one type only, full days or a half day. Sundays and holidays inside a leave are not
// counted. Each month's total is there to check against the payslip.
// Record: { kind:'leave', from:'YYYY-MM-DD', to:'YYYY-MM-DD', half:true|false, note }
import * as store from './store.js';
import { addDays, dowOf, parseYmd, DOW_S, MON_S } from './dates.js';

const holMap = () => new Map(store.list('holiday').map(h => [h.date, h.name]));
const endOf = l => (l.half ? l.from : (l.to && l.to >= l.from ? l.to : l.from));

// The days a leave counts, and the ones it skips (Sundays and holidays).
export function leaveDays(l, hol = holMap()) {
  const days = [], skipped = [];
  if (!l || !l.from) return { days, skipped };
  const to = endOf(l);
  for (let d = l.from, i = 0; d <= to && i < 400; d = addDays(d, 1), i++) {
    if (dowOf(d) === 0 || hol.has(d)) skipped.push(d); else days.push(d);
  }
  return { days, skipped };
}
// The first working day on or after d: not a Sunday or a holiday (Saturday is a working day),
// and with leaves: true, not a day of full-day leave either.
export function workingDayFrom(d, leaves = false) {
  const hol = holMap();
  const off = leaves ? leaveOn(d, addDays(d, 60)) : new Map();
  let x = d;
  for (let i = 0; i < 60 && (dowOf(x) === 0 || hol.has(x) || (off.has(x) && !off.get(x).half)); i++) x = addDays(x, 1);
  return x;
}
const per = l => (l.half ? 0.5 : 1);
export const leaveTotal = (l, hol = holMap()) => leaveDays(l, hol).days.length * per(l);

// "Christmas and Sunday not counted"
export function skippedText(l, hol = holMap()) {
  const { skipped } = leaveDays(l, hol);
  if (!skipped.length) return '';
  const names = [];
  let sundays = 0;
  for (const d of skipped) { if (hol.has(d)) names.push(hol.get(d)); else sundays++; }
  if (sundays) names.push(sundays > 1 ? 'Sundays' : 'Sunday');
  const list = names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}` : names[0];
  return `${list} not counted`;
}

// Every counted leave day between two dates: date → { id, half }
export function leaveOn(a, b) {
  const hol = holMap();
  const m = new Map();
  for (const l of store.list('leave')) {
    if (!l.from || l.from > b || endOf(l) < a) continue;
    for (const d of leaveDays(l, hol).days) if (d >= a && d <= b) m.set(d, { id: l.id, half: !!l.half, note: l.note || '' });
  }
  return m;
}

// Leaves touching a month 'YYYY-MM', with the days each counts in that month.
export function leavesInMonth(ym) {
  const hol = holMap();
  const out = [];
  for (const l of store.list('leave')) {
    if (!l.from) continue;
    const inM = leaveDays(l, hol).days.filter(d => d.slice(0, 7) === ym);
    if (!inM.length && !(l.from.slice(0, 7) <= ym && endOf(l).slice(0, 7) >= ym)) continue;
    out.push({ l, n: inM.length * per(l) });
  }
  return out.sort((x, y) => x.l.from.localeCompare(y.l.from));
}
export const monthTotal = ym => leavesInMonth(ym).reduce((s, x) => s + x.n, 0);

export const fmtN = n => (Number.isInteger(n) ? String(n) : n.toFixed(1));
const short = d => { const x = parseYmd(d); return `${DOW_S[x.getDay()]} ${x.getDate()}`; };
const withMon = d => `${short(d)} ${MON_S[parseYmd(d).getMonth()]}`;
// "Mon 7 Dec", "Thu 24 – Mon 28 Dec", "Thu 31 Dec – Fri 1 Jan"
export function rangeText(l) {
  const to = endOf(l);
  if (to === l.from) return withMon(l.from);
  return l.from.slice(0, 7) === to.slice(0, 7) ? `${short(l.from)} – ${withMon(to)}` : `${withMon(l.from)} – ${withMon(to)}`;
}
