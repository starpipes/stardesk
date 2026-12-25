// Outstation trips and the money you spent on them, claimed at actual cost.
// Trip:    { kind:'trip', place, from, to, purpose, cur, rate, status, claim_date, submitted_on, paid_on, loose }
//          loose: a claim made from expenses that belong to no trip.
// Expense: { kind:'expense', trip_id, date, type, what, cur:'INR'|'AED'…, raw:'1219+200', base:1419, bill }
// Bills are paper: 'bill' only says whether it is in hand.
import * as store from './store.js';
import { todayYmd, addDays, combine, diffDays, parseYmd, dmyNum, DOW_S, MON_S } from './dates.js';
import { workingDayFrom } from './leaves.js';
import { setDone } from './tasks.js';

export const TYPES = [['Flight', 'plane'], ['Hotel', 'bed'], ['Cab', 'car'], ['Food', 'food'], ['Phone', 'device']];
export const typeIcon = t => (TYPES.find(x => x[0] === t) || ['', 'tag'])[1];
export const CURRENCIES = ['AED', 'USD', 'SGD', 'EUR', 'GBP', 'SAR'];
export const TRIP_STATUS = { draft: ['Not submitted', 'slate'], submitted: ['Submitted', 'amb'], paid: ['Paid', 'grn'] };
export const statusOf = t => (TRIP_STATUS[t.status] ? t.status : 'draft');

// Types you have typed yourself, the most used first.
export function ownTypes() {
  const n = new Map();
  for (const e of store.list('expense')) if (e.type && e.type !== 'Other' && !TYPES.some(t => t[0] === e.type)) n.set(e.type, (n.get(e.type) || 0) + 1);
  return [...n.entries()].sort((a, b) => b[1] - a[1]).map(x => x[0]);
}

// ---------- money ----------
// "1,219 + 200" → 1419. null when it is not a number or a simple sum.
export function sumOf(text) {
  const s = String(text ?? '').replace(/[,\s₹]/g, '');
  if (!/^\d*\.?\d+([+-]\d*\.?\d+)*$/.test(s)) return null;
  const n = (s.match(/[+-]?\d*\.?\d+/g) || []).reduce((a, x) => a + parseFloat(x), 0);
  return Math.round(n * 100) / 100;
}
export const isSum = text => /\d\s*[+-]/.test(String(text ?? ''));
// In rupees. Another currency uses the trip's rate and is rounded to the rupee.
export function amountOf(e, trip) {
  const base = +e.base || 0;
  if (!e.cur || e.cur === 'INR') return base;
  return Math.round(base * (+(trip && trip.rate) || 0));
}
export const needsRate = (e, trip) => !!e.cur && e.cur !== 'INR' && !(+(trip && trip.rate) > 0);

const byDate = (a, b) => (a.date || '').localeCompare(b.date || '') || (a.created_at || '').localeCompare(b.created_at || '');
export const listTrips = () => store.list('trip').sort((a, b) => (b.from || '').localeCompare(a.from || '') || (b.created_at || '').localeCompare(a.created_at || ''));
// The expenses of a trip in date order; with no id, the ones that belong to no trip.
export function expensesOf(id) {
  return store.list('expense').filter(e => (id ? e.trip_id === id : !e.trip_id || !store.get(e.trip_id))).sort(byDate);
}
export function tripSum(trip) {
  const list = expensesOf(trip ? trip.id : null);
  const total = Math.round(list.reduce((s, e) => s + amountOf(e, trip), 0) * 100) / 100;
  return { list, total, n: list.length, bills: list.filter(e => e.bill).length, missing: list.filter(e => !e.bill).length, noRate: list.filter(e => needsRate(e, trip)).length };
}
export const tripName = t => (t.loose ? 'Other expenses' : t.place || 'Trip');

const n2 = n => (+n || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 });
// What the form says: "Thrissur to airport (1,219 + 200)", "Lunch (30 AED × 26.23)"
export function particulars(e, trip) {
  const what = e.what || e.type || 'Expense';
  const parts = isSum(e.raw) ? (String(e.raw).replace(/[,\s₹]/g, '').match(/[+-]?\d*\.?\d+/g) || []).map((x, i) => { const v = n2(Math.abs(parseFloat(x))); return i ? `${x[0] === '-' ? '−' : '+'} ${v}` : v; }).join(' ') : '';
  if (e.cur && e.cur !== 'INR') return `${what} (${parts || n2(e.base)} ${e.cur} × ${trip && trip.rate ? n2(trip.rate) : '?'})`;
  return parts ? `${what} (${parts})` : what;
}
// The rows of the claim, with the number to write on each paper bill, in date order.
export function claimRows(trip) {
  let no = 0;
  return expensesOf(trip.id).map(e => ({ e, no: e.bill ? ++no : null, amount: amountOf(e, trip), text: particulars(e, trip) }));
}

const ONES = ['', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen'];
const TENS = ['', '', 'twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety'];
const upTo99 = n => (n < 20 ? ONES[n] : `${TENS[Math.floor(n / 10)]}${n % 10 ? ' ' + ONES[n % 10] : ''}`);
function words(n) {
  const out = [];
  const crore = Math.floor(n / 1e7); n %= 1e7;
  if (crore) out.push(`${words(crore)} crore`);
  const lakh = Math.floor(n / 1e5); n %= 1e5;
  if (lakh) out.push(`${upTo99(lakh)} lakh`);
  const th = Math.floor(n / 1000); n %= 1000;
  if (th) out.push(`${upTo99(th)} thousand`);
  const h = Math.floor(n / 100); n %= 100;
  if (h) out.push(`${ONES[h]} hundred`);
  if (n) out.push(out.length ? `and ${upTo99(n)}` : upTo99(n));
  return out.join(' ');
}
// "Rupees six thousand three hundred and eighty seven only"
export function inWords(amount) {
  const paise = Math.round((+amount || 0) * 100);
  const r = Math.floor(paise / 100), p = paise % 100;
  return `Rupees ${r ? words(r) : 'zero'}${p ? ` and ${upTo99(p)} paise` : ''} only`;
}

// ---------- dates ----------
const day = d => { const x = parseYmd(d); return `${DOW_S[x.getDay()]} ${x.getDate()}`; };
const mon = d => MON_S[parseYmd(d).getMonth()];
// "Mon 28 to Wed 30 Dec", "Wed 30 Dec to Sat 2 Jan"
export function tripDates(t) {
  if (!t.from) return '';
  const y = parseYmd(t.to || t.from).getFullYear() === new Date().getFullYear() ? '' : ` ${(t.to || t.from).slice(0, 4)}`;
  if (!t.to || t.to === t.from) return `${day(t.from)} ${mon(t.from)}${y}`;
  return t.from.slice(0, 7) === t.to.slice(0, 7) ? `${day(t.from)} to ${day(t.to)} ${mon(t.to)}${y}` : `${day(t.from)} ${mon(t.from)} to ${day(t.to)} ${mon(t.to)}${y}`;
}
// "16-07 to 19-07-2026", for the form
export function formDates(t) {
  if (!t.to || t.to === t.from) return dmyNum(t.from);
  return t.from.slice(0, 4) === t.to.slice(0, 4) ? `${dmyNum(t.from).slice(0, 5)} to ${dmyNum(t.to)}` : `${dmyNum(t.from)} to ${dmyNum(t.to)}`;
}
export const isOn = (t, d = todayYmd()) => !t.loose && t.from <= d && (t.to || t.from) >= d;
export const dayOf = (t, d = todayYmd()) => (isOn(t, d) && t.to !== t.from ? `day ${diffDays(t.from, d) + 1} of ${diffDays(t.from, t.to) + 1}` : '');
// The trip a new expense most likely belongs to: the one you are on, else one that ended in
// the last three weeks or starts within two, still not submitted.
export function likelyTrip(d = todayYmd()) {
  const open = listTrips().filter(t => !t.loose && statusOf(t) === 'draft');
  const gap = t => (isOn(t, d) ? 0 : t.from > d ? diffDays(d, t.from) + 0.5 : diffDays(t.to || t.from, d));
  return open.filter(t => (t.from > d ? gap(t) <= 14.5 : gap(t) <= 21)).sort((a, b) => gap(a) - gap(b))[0] || null;
}
// Everything on the calendar between two dates: one item for each day of a trip.
export function tripDaysBetween(a, b) {
  const out = [];
  for (const t of store.list('trip')) {
    if (t.loose || !t.from || t.from > b || (t.to || t.from) < a) continue;
    for (let d = t.from < a ? a : t.from, i = 0; d <= (t.to || t.from) && d <= b && i < 200; d = addDays(d, 1), i++) out.push({ date: d, trip: t });
  }
  return out;
}

// ---------- the to-do: submit the claim on the first working day after the trip ----------
const TIME = '09:30';
export const tripTodoId = id => store.stableId('c1a10d03', id);
const remindAt = d => { const at = combine(d, TIME); return at.getTime() > Date.now() ? at.toISOString() : null; };
export const claimDay = t => { const today = todayYmd(); const d = workingDayFrom(addDays(t.to || t.from, 1), true); return d < today ? workingDayFrom(today, true) : d; };

export function syncTripTodo(t) {
  if (!t || t.loose || statusOf(t) !== 'draft') return;
  const id = tripTodoId(t.id);
  const title = `Submit ${t.place} trip claim`;
  if (!store.has(id)) {
    const due = claimDay(t);
    store.create('task', {
      title, notes: '', due_date: due, due_time: TIME, remind: 'at', remind_at: remindAt(due), priority: null, category: '', repeat: 'none',
      link: { kind: 'trip', id: t.id }, auto_date: due, trip_to: t.to || t.from, done: false
    }, { id });
    return;
  }
  const task = store.get(id);
  if (!task || task.done) return;
  const patch = {};
  if (task.title !== title) patch.title = title;
  // the trip's dates changed, or a holiday or leave was added: move it, unless you moved it yourself
  const moved = task.trip_to !== (t.to || t.from);
  const mine = task.due_date !== task.auto_date || task.remind === 'custom';
  if (moved || (!mine && task.auto_date >= todayYmd())) {
    const due = claimDay(t);
    if (moved || due !== task.auto_date) Object.assign(patch, { due_date: due, due_time: TIME, remind: 'at', remind_at: remindAt(due), auto_date: due, trip_to: t.to || t.from });
  }
  if (Object.keys(patch).length) store.update(id, patch);
}
export function syncTripTodos() { for (const t of store.list('trip')) syncTripTodo(t); }

// Changes the claim's status and keeps its to-do in step. Returns an undo function.
export function setTripStatus(id, status) {
  const t = store.get(id);
  if (!t) return () => {};
  const snap = store.snapshot(id), was = statusOf(t);
  const task = store.get(tripTodoId(id));
  const tsnap = task ? store.snapshot(task.id) : null;
  const today = todayYmd();
  store.update(id, {
    status,
    submitted_on: status === 'draft' ? null : t.submitted_on || today,
    paid_on: status === 'paid' ? today : null,
    claim_date: status === 'draft' ? t.claim_date || null : t.claim_date || today
  });
  if (task && !task.done && status !== 'draft') setDone(task.id, true);
  // back to not submitted: the to-do opens again, on a day that has not passed
  if (task && task.done && status === 'draft' && was !== 'draft') {
    setDone(task.id, false);
    if (task.due_date < today) { const due = claimDay(t); store.update(task.id, { due_date: due, due_time: TIME, remind: 'at', remind_at: remindAt(due), auto_date: due }); }
  }
  return () => { if (tsnap) store.restore(tsnap); store.restore(snap); };
}

// Expenses that belong to no trip, put together as one claim.
export function claimLoose() {
  const list = expensesOf(null);
  if (!list.length) return null;
  const t = store.create('trip', { loose: true, place: '', from: list[0].date, to: list[list.length - 1].date, purpose: '', cur: null, rate: null, status: 'draft', claim_date: null, submitted_on: null, paid_on: null });
  list.forEach(e => store.update(e.id, { trip_id: t.id }));
  return t;
}
// Removing a trip removes its expenses; removing a claim of loose expenses only sets them free.
export function removeTrip(id) {
  const t = store.get(id);
  if (!t) return () => {};
  const task = store.get(tripTodoId(id));
  const snaps = [t, ...expensesOf(id), task].filter(Boolean).map(r => store.snapshot(r.id));
  expensesOf(id).forEach(e => (t.loose ? store.update(e.id, { trip_id: null }) : store.remove(e.id)));
  if (task) store.remove(task.id);
  store.remove(id);
  return () => snaps.forEach(s => store.restore(s));
}
