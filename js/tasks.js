// Task rules: reminders, repeats, finishing and snoozing.
import * as store from './store.js';
import { addDays, addMonths, combine, diffDays, dowOf, fmtTime, hmOf, relDay, ymd, todayYmd, fmtWhen } from './dates.js';

// Two levels only: High, or normal (no priority). Older "medium" and "low" count as normal.
export const PRIO = { high: 'High' };
export const PRIO_RANK = { high: 0 };
export const isHigh = t => !!t && t.priority === 'high';
// Where a task came from: 'team' (a follow-up on team work), or 'mine'.
export const sourceOf = t => (t && t.link && t.link.kind === 'work' ? 'team' : 'mine');
export const REPEAT = { none: 'Never', daily: 'Every day', weekdays: 'Every weekday', weekly: 'Every week', monthly: 'Every month', yearly: 'Every year' };

export function computeRemindAt(t) {
  const r = t.remind || 'none';
  if (r === 'none') return null;
  if (r === 'custom') return t.remind_at || null;
  if (!t.due_date) return null;
  const base = combine(t.due_date, t.due_time || '09:30');
  if (r === 'at') return base.toISOString();
  if (r === 'm15') return new Date(base.getTime() - (t.due_time ? 15 * 60000 : 0)).toISOString();
  if (r === 'h1') return new Date(base.getTime() - (t.due_time ? 3600000 : 0)).toISOString();
  if (r === 'd1') return combine(addDays(t.due_date, -1), t.due_time || '09:30').toISOString();
  // the day before at 9:30 AM, whatever the time (used for weddings and other functions)
  if (r === 'd1am') return combine(addDays(t.due_date, -1), '09:30').toISOString();
  return null;
}

export function nextDue(t) {
  if (!t.due_date || !t.repeat || t.repeat === 'none') return null;
  const s = t.due_date;
  switch (t.repeat) {
    case 'daily': return addDays(s, 1);
    case 'weekdays': { let n = addDays(s, 1); while (dowOf(n) === 0 || dowOf(n) === 6) n = addDays(n, 1); return n; }
    case 'weekly': return addDays(s, 7);
    case 'monthly': return addMonths(s, 1, t.anchor);
    case 'yearly': return addMonths(s, 12, t.anchor);
    default: return null;
  }
}

const SYSTEM = ['id', 'kind', 'created_at', 'updated_at', 'deleted', '_dirty', 'done', 'done_at'];

// Finish or un-finish. A repeating task creates its next copy when finished.
export function setDone(id, done) {
  const before = store.snapshot(id);
  if (!before) return null;
  let created = null;
  if (done) {
    store.update(id, { done: true, done_at: new Date().toISOString() });
    const nd = before.done ? null : nextDue(before);
    if (nd) {
      const fields = {};
      for (const [k, v] of Object.entries(before)) if (!SYSTEM.includes(k)) fields[k] = v;
      fields.due_date = nd;
      fields.done = false;
      if (before.remind === 'custom' && before.remind_at) {
        fields.remind_at = new Date(Date.parse(before.remind_at) + diffDays(before.due_date, nd) * 86400000).toISOString();
      } else fields.remind_at = computeRemindAt(fields);
      created = store.create('task', fields);
    }
  } else {
    store.update(id, { done: false, done_at: null });
  }
  return { created, undo: () => { if (created) store.remove(created.id); store.restore(before); } };
}

// "Remind me later": move the task to that moment and set a reminder there.
export function snooze(id, when) {
  const before = store.snapshot(id);
  if (!before) return () => {};
  store.update(id, { due_date: ymd(when), due_time: hmOf(when), remind: 'custom', remind_at: when.toISOString(), done: false, done_at: null });
  return () => store.restore(before);
}

export const isOverdue = (t, today = todayYmd()) => !t.done && !!t.due_date && t.due_date < today;

export function byTime(a, b) {
  return (a.due_time ? 1 : 0) - (b.due_time ? 1 : 0)
    || (a.due_time || '').localeCompare(b.due_time || '')
    || (PRIO_RANK[a.priority] ?? 3) - (PRIO_RANK[b.priority] ?? 3)
    || (a.created_at || '').localeCompare(b.created_at || '');
}
export const byDateTime = (a, b) => (a.due_date || '9999').localeCompare(b.due_date || '9999') || byTime(a, b);

export function reminderLabel(t) {
  if (!t.remind_at) return '';
  const d = new Date(t.remind_at);
  if (ymd(d) === t.due_date && hmOf(d) === t.due_time) return 'Reminder on';
  return ymd(d) === t.due_date ? `Reminder ${fmtTime(hmOf(d))}` : `Reminder ${fmtWhen(d)}`;
}
export function lateLabel(t, today = todayYmd()) {
  const n = diffDays(t.due_date, today);
  return n === 1 ? '1 day late' : `${n} days late`;
}
export function whenLabel(t) {
  if (!t.due_date) return 'No date';
  return relDay(t.due_date) + (t.due_time ? `, ${fmtTime(t.due_time)}` : '');
}
