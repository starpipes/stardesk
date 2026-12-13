// Keeps one task in My tasks in step with another record: a work follow-up,
// a facility renewal, a loan EMI. The task carries link = { kind, id, role }.
import * as store from './store.js';
import { computeRemindAt } from './tasks.js';

const same = (a, b) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);

export const linkedTasks = (rec, role) =>
  store.list('task').filter(t => t.link && t.link.id === rec.id && (!role || t.link.role === role));

// want: null removes the open linked task; otherwise the task fields to keep.
// want.done: true marks it done, false re-opens it, undefined leaves it as it is
// (unless the date moved, which re-opens it).
export function syncLinked(rec, role, want) {
  const mine = linkedTasks(rec, role);
  const open = mine.filter(t => !t.done);
  if (!want) { open.forEach(t => store.remove(t.id)); return null; }
  const cur = open[0] || mine.sort((a, b) => (b.updated_at || '').localeCompare(a.updated_at || ''))[0] || null;
  open.slice(1).forEach(t => store.remove(t.id));
  const { done, ...rest } = want;
  const fields = { notes: '', priority: null, category: '', repeat: 'none', remind: 'at', due_time: null, ...rest, link: { kind: rec.kind, id: rec.id, role } };
  if (fields.remind !== 'custom') fields.remind_at = computeRemindAt(fields);
  if (fields.repeat && fields.repeat !== 'none' && fields.due_date) fields.anchor = fields.anchor || +fields.due_date.slice(8);
  if (cur) {
    const patch = { ...fields };
    if (done === true && !cur.done) { patch.done = true; patch.done_at = new Date().toISOString(); }
    else if (done === false && cur.done) { patch.done = false; patch.done_at = null; }
    else if (done === undefined && cur.done && cur.due_date !== fields.due_date) { patch.done = false; patch.done_at = null; }
    if (Object.keys(patch).every(k => same(cur[k], patch[k]))) return cur.id;
    store.update(cur.id, patch);
    return cur.id;
  }
  if (done) return null;
  return store.create('task', { ...fields, done: false }).id;
}

export const removeLinked = rec => linkedTasks(rec).filter(t => !t.done).forEach(t => store.remove(t.id));

// Runs fn and returns an undo that puts the record and its linked tasks back as they were.
export function undoable(recId, fn) {
  const rec = store.get(recId);
  const snap = store.snapshot(recId);
  const before = rec ? linkedTasks(rec).map(t => store.snapshot(t.id)) : [];
  const ids = new Set(before.map(s => s.id));
  const out = fn();
  return {
    out,
    undo: () => {
      if (rec) linkedTasks(rec).filter(t => !ids.has(t.id)).forEach(t => store.remove(t.id));
      before.forEach(s => store.restore(s));
      if (snap) store.restore(snap);
    }
  };
}
