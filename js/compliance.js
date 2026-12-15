// Compliance due dates (GST, TDS, PF and ESI, income tax, and any you add), and the marks
// that say one was filed or paid. Shared by Finance, Today and the Calendar.
//
// Rule: { kind:'comprule', name, ckind:'GST'|'TDS'|'PFESI'|'IT'|'OTHER',
//   freq:'monthly' (day, except:{ month: day }) | 'dates' (dates:[{ m, d, label }], every year) | 'once' (date),
//   period:'prev' (a monthly due is for the month before), what (e.g. 'Sales return'),
//   remind_days, notes, from (dates before this are not tracked), preset }
// Done mark: { kind:'compdone', rule_id, due, done_on }. Its id comes from the rule and the date,
// so the phone and the laptop share one mark.
import * as store from './store.js';
import { todayYmd, addDays, combine, diffDays, dm, dmy, MON_L, MON_S } from './dates.js';

export const CKINDS = {
  GST: ['GST', 'var(--blu)', 'var(--blu-s)'],
  TDS: ['TDS', 'var(--teal)', 'var(--teal-s)'],
  PFESI: ['PF & ESI', 'var(--pur)', 'var(--pur-s)'],
  IT: ['Income tax', 'var(--rose)', 'var(--rose-s)'],
  OTHER: ['Other', 'var(--slate)', 'var(--slate-s)']
};
export const ckindOf = r => (CKINDS[r.ckind] ? r.ckind : 'OTHER');
export const REMIND = [1, 3, 7, 15];

// Due dates before this are not asked about.
const TRACK_FROM = '2026-12-01';
const pid = n => `c0de0000-0000-4000-8000-${String(n).padStart(12, '0')}`;
export const PRESETS = [
  { id: pid(1), preset: 'gstr1', name: 'GSTR-1', ckind: 'GST', freq: 'monthly', day: 11, period: 'prev', what: 'Sales return', remind_days: 3 },
  { id: pid(2), preset: 'gstr3b', name: 'GSTR-3B', ckind: 'GST', freq: 'monthly', day: 20, period: 'prev', what: 'Summary return and tax', remind_days: 3 },
  { id: pid(3), preset: 'tds', name: 'TDS and TCS payment', ckind: 'TDS', freq: 'monthly', day: 7, except: { 4: 30 }, period: 'prev', what: 'Tax deducted', remind_days: 3 },
  { id: pid(4), preset: 'pf', name: 'PF payment', ckind: 'PFESI', freq: 'monthly', day: 15, period: 'prev', what: 'Contribution', remind_days: 3 },
  { id: pid(5), preset: 'esi', name: 'ESI payment', ckind: 'PFESI', freq: 'monthly', day: 15, period: 'prev', what: 'Contribution', remind_days: 3 },
  { id: pid(6), preset: 'advtax', name: 'Advance tax', ckind: 'IT', freq: 'dates', dates: [{ m: 6, d: 15, label: '15% of the year’s tax' }, { m: 9, d: 15, label: '45% of the year’s tax' }, { m: 12, d: 15, label: '75% of the year’s tax' }, { m: 3, d: 15, label: 'All of the year’s tax' }], remind_days: 7 },
  { id: pid(7), preset: 'tdsret', name: 'TDS returns · 24Q, 26Q', ckind: 'TDS', freq: 'dates', dates: [{ m: 7, d: 31, label: 'For Apr to Jun' }, { m: 10, d: 31, label: 'For Jul to Sep' }, { m: 1, d: 31, label: 'For Oct to Dec' }, { m: 5, d: 31, label: 'For Jan to Mar' }], remind_days: 3 }
];

// The India due dates are added once on each device. A deleted one is not added back.
export function seedCompliance() {
  const old = '2000-01-01T00:00:00.000Z';
  for (const p of PRESETS) {
    if (store.has(p.id)) continue;
    const { id, ...f } = p;
    store.create('comprule', { day: null, except: null, dates: null, date: null, period: '', what: '', notes: '', ...f, from: TRACK_FROM }, { id, updated_at: old, dirty: false, silent: true });
  }
}

const presetIdx = new Map(PRESETS.map((p, i) => [p.id, i]));
const order = r => (presetIdx.has(r.id) ? presetIdx.get(r.id) : 100);
export const rules = () => store.list('comprule').sort((a, b) => order(a) - order(b) || (a.created_at || '').localeCompare(b.created_at || ''));

const pad = n => String(n).padStart(2, '0');
const daysIn = (y, m) => new Date(y, m, 0).getDate();
const ymdOf = (y, m, d) => `${y}-${pad(m)}-${pad(Math.min(d, daysIn(y, m)))}`;

// The dates a rule falls due between a and b: [{ date, label }].
export function dueDates(r, a, b) {
  const out = [];
  const from = r.from && r.from > a ? r.from : a;
  if (from > b) return out;
  const y0 = +from.slice(0, 4), y1 = +b.slice(0, 4);
  if (r.freq === 'once') {
    if (r.date && r.date >= from && r.date <= b) out.push({ date: r.date, label: '' });
  } else if (r.freq === 'monthly') {
    let y = y0, m = +from.slice(5, 7);
    const mEnd = +b.slice(5, 7);
    while (y < y1 || (y === y1 && m <= mEnd)) {
      const date = ymdOf(y, m, (r.except && +r.except[m]) || +r.day || 1);
      if (date >= from && date <= b) out.push({ date, label: r.period === 'prev' ? `for ${MON_L[(m + 10) % 12]}` : '' });
      if (++m > 12) { m = 1; y++; }
    }
  } else if (r.freq === 'dates') {
    for (let y = y0; y <= y1; y++) for (const x of r.dates || []) {
      if (!x || !x.m || !x.d) continue;
      const date = ymdOf(y, +x.m, +x.d);
      if (date >= from && date <= b) out.push({ date, label: x.label || '' });
    }
    out.sort((p, q) => p.date.localeCompare(q.date));
  }
  return out;
}

const keyOf = (rid, date) => `${rid}|${date}`;
export const doneId = (rid, date) => store.stableId('c0de0d0e', keyOf(rid, date));
function doneMap() {
  const m = new Map();
  for (const x of store.list('compdone')) m.set(keyOf(x.rule_id, x.due), x);
  return m;
}

// Every due date between a and b, by date: { key, rule, date, label, done (the mark, or null) }.
export function duesBetween(a, b) {
  const marks = doneMap();
  const out = [];
  for (const r of rules()) for (const x of dueDates(r, a, b)) out.push({ key: keyOf(r.id, x.date), rule: r, date: x.date, label: x.label, done: marks.get(keyOf(r.id, x.date)) || null });
  return out.sort((p, q) => p.date.localeCompare(q.date) || order(p.rule) - order(q.rule));
}
// Not done and past the date (looking back 90 days), and not done today.
export const lateDues = (today = todayYmd()) => duesBetween(addDays(today, -90), addDays(today, -1)).filter(d => !d.done);
export const todayDues = (today = todayYmd()) => duesBetween(today, today).filter(d => !d.done);
export const compAttention = (today = todayYmd()) => lateDues(today).length + todayDues(today).length;

// 'late' | 'today' | 'soon' | 'done', with the words for its label
export function statusOf(d, today = todayYmd()) {
  if (d.done) return ['done', d.done.done_on === today ? 'Done today' : `Done ${dm(d.done.done_on)}`];
  const n = diffDays(today, d.date);
  if (n < 0) return ['late', `Late · ${-n === 1 ? '1 day' : -n + ' days'}`];
  if (n === 0) return ['today', 'Due today'];
  return ['soon', n === 1 ? 'Tomorrow' : `In ${n} days`];
}

// Marks a due date done (or not). Returns an undo function.
export function setDone(ruleId, due, on) {
  const id = doneId(ruleId, due);
  const snap = store.snapshot(id);
  if (on) store.create('compdone', { rule_id: ruleId, due, done_on: todayYmd() }, { id });
  else store.remove(id);
  return () => { if (snap) store.restore(snap); else store.remove(id); };
}

const ord = n => { const s = n % 100; return n + (s > 10 && s < 14 ? 'th' : ({ 1: 'st', 2: 'nd', 3: 'rd' }[n % 10] || 'th')); };
// "11th of every month", "15 Jun · 15 Sep · 15 Dec · 15 Mar"
export function scheduleText(r) {
  if (r.freq === 'once') return r.date ? `Once, ${dmy(r.date)}` : 'Once';
  if (r.freq === 'dates') return (r.dates || []).filter(x => x && x.m && x.d).map(x => `${x.d} ${MON_S[x.m - 1]}`).join(' · ') || 'No dates yet';
  let s = `${ord(+r.day || 1)} of every month`;
  for (const [m, d] of Object.entries(r.except || {})) s += r.period === 'prev' ? ` · ${MON_L[(+m + 10) % 12]} by ${d} ${MON_L[+m - 1]}` : ` · ${MON_L[+m - 1]} on the ${ord(+d)}`;
  return s;
}

// ---------- reminders ----------
// Each due date not yet done gets one hidden calendar event at 10:00 AM, the set number of days
// before. Like the points reminders, its id comes from the rule and the date.
const EV = 'c0de0e7e';
export function syncComplianceReminders(today = todayYmd()) {
  const want = new Map();
  for (const d of duesBetween(today, addDays(today, 45))) {
    if (d.done) continue;
    const day = addDays(d.date, -(+d.rule.remind_days || 0));
    if (day < addDays(today, -1)) continue;
    want.set(store.stableId(EV, d.key), { d, day });
  }
  const have = new Map(store.list('event').filter(e => e.auto === 'compliance').map(e => [e.id, e]));
  for (const [id, { d, day }] of want) {
    const at = combine(day, '10:00');
    const iso = at.toISOString();
    const e = have.get(id);
    const remind_at = e && e.remind_at === iso ? iso : (at.getTime() > Date.now() ? iso : null);
    const fields = { title: `${d.rule.name} due ${dm(d.date)}`, notes: [CKINDS[ckindOf(d.rule)][0], d.label].filter(Boolean).join(' · '), date: day, remind_at, due: d.date, rule_id: d.rule.id };
    if (e) {
      if (e.title !== fields.title || e.notes !== fields.notes || e.date !== fields.date || e.remind_at !== fields.remind_at) store.update(id, fields);
    } else {
      store.create('event', { ...fields, time: '10:00', end_time: '', place: '', color: 'slate', remind: 'at', auto: 'compliance', done: false }, { id });
    }
  }
  for (const [id] of have) if (!want.has(id)) store.remove(id);
}
