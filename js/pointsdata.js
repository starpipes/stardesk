// Discussion points: the data and the rules, shared by Points, To do, Today and Calendar.
// Record: { kind:'point', text, people:[personId…], person_id (the first person, kept for older copies),
//   priority:'high'|null, discuss_on:'YYYY-MM-DD'|null, remind:true|false,
//   discussed_with:{ personId:'YYYY-MM-DD' }, status:'open'|'discussed', raised_on, discussed_on, outcome }
// A point shared with several people is ticked off for each person separately.
import * as store from './store.js';
import { todayYmd, combine, addDays } from './dates.js';
import { person, firstName } from './people.js';

export const peopleOf = x => (Array.isArray(x.people) && x.people.length ? x.people : (x.person_id ? [x.person_id] : []));
export function doneWith(x) {
  if (x.discussed_with && typeof x.discussed_with === 'object') return x.discussed_with;
  // points made before several people were possible: one person, one status
  return x.status === 'discussed' && x.person_id ? { [x.person_id]: x.discussed_on || x.raised_on || todayYmd() } : {};
}
export const isOpenFor = (x, pid) => peopleOf(x).includes(pid) && !doneWith(x)[pid];
export const isOpen = x => peopleOf(x).some(pid => !doneWith(x)[pid]);
export const openPoints = () => store.list('point').filter(isOpen);
export const pointsFor = pid => store.list('point').filter(x => peopleOf(x).includes(pid));
export const openFor = pid => pointsFor(pid).filter(x => isOpenFor(x, pid));
export const waitingWith = x => peopleOf(x).filter(pid => !doneWith(x)[pid]);

// High first, then by date to discuss, then oldest first.
export const byWaiting = (a, b) => (a.priority === 'high' ? 0 : 1) - (b.priority === 'high' ? 0 : 1)
  || (a.discuss_on || '9999').localeCompare(b.discuss_on || '9999')
  || (a.raised_on || '').localeCompare(b.raised_on || '') || (a.created_at || '').localeCompare(b.created_at || '');

// Tick (or untick) a point for one person. Returns an undo function.
export function tick(id, pid, on, day = todayYmd()) {
  const x = store.get(id);
  if (!x) return () => {};
  const snap = store.snapshot(id);
  const dw = { ...doneWith(x) };
  if (on) dw[pid] = day; else delete dw[pid];
  const ppl = peopleOf(x);
  const all = ppl.length > 0 && ppl.every(p => dw[p]);
  store.update(id, { discussed_with: dw, people: ppl, person_id: ppl[0] || x.person_id || null, status: all ? 'discussed' : 'open', discussed_on: all ? Object.values(dw).sort().pop() : null });
  return () => store.restore(snap);
}

// "Antio", "Antio & Bobby", "Antio, Bobby +2"
export function namesLabel(ids) {
  const n = ids.map(id => person(id)).filter(Boolean).map(p => firstName(p.name));
  if (!n.length) return 'someone';
  if (n.length === 1) return n[0];
  if (n.length === 2) return `${n[0]} & ${n[1]}`;
  return `${n[0]}, ${n[1]} +${n.length - 2}`;
}

// Open points that have a date, one entry per date: who is waiting and how many points.
export function pointDays() {
  const m = new Map();
  for (const x of store.list('point')) {
    if (!x.discuss_on) continue;
    const open = waitingWith(x);
    if (!open.length) continue;
    let d = m.get(x.discuss_on);
    if (!d) m.set(x.discuss_on, d = { date: x.discuss_on, people: [], count: 0, high: false, remind: false });
    d.count++;
    if (x.priority === 'high') d.high = true;
    if (x.remind) d.remind = true;
    for (const pid of open) if (!d.people.includes(pid)) d.people.push(pid);
  }
  return [...m.values()].sort((a, b) => a.date.localeCompare(b.date));
}
export const pointDaysBetween = (a, b) => pointDays().filter(d => d.date >= a && d.date <= b);

// The next date someone has points set for (today or later).
export function nextDateFor(pid, today = todayYmd()) {
  return openFor(pid).map(x => x.discuss_on).filter(d => d && d >= today).sort()[0] || null;
}

// ---------- 9:00 AM reminders ----------
// Each date with points marked "remind me" gets one hidden calendar event at 9:00 AM.
// Its id comes from the date, so the phone and the laptop always share the same one.
const eventId = d => `d15c0000-0000-4000-8000-${d.replace(/-/g, '').padStart(12, '0')}`;

export function syncPointDays() {
  const want = new Map(pointDays().filter(d => d.remind && d.date >= addDays(todayYmd(), -1)).map(d => [d.date, d]));
  const have = new Map(store.list('event').filter(e => e.auto === 'points').map(e => [e.date, e]));
  for (const [date, d] of want) {
    const at = combine(date, '09:00');
    const e = have.get(date);
    const iso = at.toISOString();
    const remind_at = e && e.remind_at === iso ? iso : (at.getTime() > Date.now() ? iso : null);
    const fields = {
      title: `Discuss points with ${namesLabel(d.people)}`,
      notes: `${d.count === 1 ? '1 point' : d.count + ' points'} to discuss`,
      remind_at, person_id: d.people[0] || null
    };
    if (e) {
      if (e.title !== fields.title || e.notes !== fields.notes || e.remind_at !== fields.remind_at || e.person_id !== fields.person_id) store.update(e.id, fields);
    } else {
      store.create('event', { ...fields, date, time: '09:00', end_time: '', place: '', color: 'violet', remind: 'at', auto: 'points', done: false }, { id: eventId(date) });
    }
  }
  for (const [date, e] of have) if (!want.has(date)) store.remove(e.id);
}
