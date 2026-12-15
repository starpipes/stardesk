// Documents that end: insurance policies, licences, agreements and so on, typed in by hand.
// Record: { kind:'document', doc_type, name, number, issuer, valid_from, valid_to, no_expiry,
//   remind_days, notes, documents:[attached files] }
import * as store from './store.js';
import { todayYmd, addDays, combine, diffDays, dm } from './dates.js';

export const DOC_REMIND = [15, 30, 60, 90];
// Offered before any document is added, with the usual reminder for each.
const STARTER_TYPES = [['Insurance', 30], ['Licence', 60], ['Agreement', 90], ['Consent', 90], ['Registration', 30]];

export const DGROUPS = {
  expired: ['Expired', 'var(--red)', 'var(--red-s)'],
  d30: ['Ends in 30 days', 'var(--amb)', 'var(--amb-s)'],
  d90: ['Ends in 90 days', 'var(--blu)', 'var(--blu-s)'],
  later: ['Later', 'var(--grn)', 'var(--grn-s)'],
  none: ['No expiry', 'var(--slate)', 'var(--slate-s)']
};
export function docGroup(d, today = todayYmd()) {
  if (d.no_expiry || !d.valid_to) return 'none';
  const n = diffDays(today, d.valid_to);
  if (n < 0) return 'expired';
  if (n <= 30) return 'd30';
  if (n <= 90) return 'd90';
  return 'later';
}

// Needs attention: inside its reminder time, or ended in the last 30 days.
export const docsDue = (today = todayYmd()) => store.list('document').filter(d => {
  if (d.no_expiry || !d.valid_to) return false;
  const n = diffDays(today, d.valid_to);
  return n >= -30 && n <= (+d.remind_days || 30);
});

// Types used before (newest first), each with the reminder last picked for it, then the starters.
export function docTypes() {
  const seen = new Map();
  const docs = store.list('document').slice().sort((a, b) => (b.updated_at || '').localeCompare(a.updated_at || ''));
  for (const d of docs) {
    const t = (d.doc_type || '').trim();
    if (t && !seen.has(t.toLowerCase())) seen.set(t.toLowerCase(), [t, +d.remind_days || 30, true]);
  }
  for (const [t, n] of STARTER_TYPES) if (!seen.has(t.toLowerCase())) seen.set(t.toLowerCase(), [t, n, false]);
  return [...seen.values()];
}
export const knownType = t => docTypes().find(x => x[0].toLowerCase() === String(t || '').trim().toLowerCase()) || null;

// End dates between a and b, for the calendar (shown with renewals).
export function expiriesBetween(a, b) {
  return store.list('document').filter(d => !d.no_expiry && d.valid_to && d.valid_to >= a && d.valid_to <= b)
    .map(d => ({ date: d.valid_to, rec: d, title: `${d.name || d.doc_type || 'Document'} ends`, sub: [d.doc_type, d.issuer].filter(Boolean).join(' · ') || 'Document' }));
}

// ---------- reminders ----------
// Two hidden calendar events per document: on the reminder day and on the day it ends, at 10:00 AM.
const EV = 'd0c0e7e0';
export function syncDocReminders(today = todayYmd()) {
  const want = new Map();
  for (const d of store.list('document')) {
    if (d.no_expiry || !d.valid_to || d.valid_to < addDays(today, -1)) continue;
    const name = d.name || d.doc_type || 'Document';
    const rday = addDays(d.valid_to, -(+d.remind_days || 30));
    if (rday >= addDays(today, -1) && rday < d.valid_to) want.set(store.stableId(EV, `${d.id}|r`), { d, day: rday, title: `${name} ends ${dm(d.valid_to)}`, notes: `${d.doc_type || 'Document'} · renew it before it ends` });
    want.set(store.stableId(EV, `${d.id}|e`), { d, day: d.valid_to, title: `${name} ends today`, notes: `${d.doc_type || 'Document'}${d.number ? ' · ' + d.number : ''}` });
  }
  const have = new Map(store.list('event').filter(e => e.auto === 'doc').map(e => [e.id, e]));
  for (const [id, w] of want) {
    const at = combine(w.day, '10:00');
    const iso = at.toISOString();
    const e = have.get(id);
    const remind_at = e && e.remind_at === iso ? iso : (at.getTime() > Date.now() ? iso : null);
    const fields = { title: w.title, notes: w.notes, date: w.day, remind_at, doc_id: w.d.id };
    if (e) {
      if (e.title !== fields.title || e.notes !== fields.notes || e.date !== fields.date || e.remind_at !== fields.remind_at) store.update(id, fields);
    } else {
      store.create('event', { ...fields, time: '10:00', end_time: '', place: '', color: 'amber', remind: 'at', auto: 'doc', done: false }, { id });
    }
  }
  for (const [id] of have) if (!want.has(id)) store.remove(id);
}
