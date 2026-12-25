// Task actions shared by every screen.
import * as store from './store.js';
import { setDone, computeRemindAt } from './tasks.js';
import { toast } from './ui.js';
import { relDay, todayYmd } from './dates.js';
import { person, firstName } from './people.js';
import { openFollowSheet } from './views/points.js';
import { markSubmitted } from './views/claims.js';
import { setTripStatus, statusOf } from './trips.js';

export function toggleTask(id) {
  const t = store.get(id);
  if (!t) return;
  const wasDone = !!t.done;
  const kind = t.link && t.link.kind;
  // a PFD follow-up: ticking it closes the point for that person, unticking makes it a follow-up again
  const x = kind === 'point' ? store.get(t.link.id) : null;
  const psnap = x ? store.snapshot(x.id) : null;
  const res = setDone(id, !wasDone);
  if (!res) return;
  const undo = () => { res.undo(); if (psnap) store.restore(psnap); };
  if (x) {
    const pid = t.link.pid;
    const outcomes = { ...(x.outcomes || {}) };
    outcomes[pid] = wasDone ? { kind: 'follow', date: t.due_date, time: t.due_time, task_id: t.id } : { kind: 'closed', date: todayYmd() };
    store.update(x.id, { outcomes });
  }
  if (!wasDone) {
    navigator.vibrate?.(12);
    if (x) {
      const p = person(t.link.pid);
      toast(`Follow-up done · closed with ${p ? firstName(p.name) : 'them'}`, { actions: [{ label: 'Follow up again', fn: () => openFollowSheet(x.id, t.link.pid) }, { label: 'Undo', fn: undo }], duration: 8000 });
      return;
    }
    if (kind === 'claim') {
      const c = store.list('claim').find(r => r.month === t.link.month);
      if (!c || c.status === 'draft') {
        toast('Marked as done', { actions: [{ label: 'Mark claim submitted', fn: () => { markSubmitted(t.link.month); toast('Claim marked submitted'); } }, { label: 'Undo', fn: undo }], duration: 8000 });
        return;
      }
    }
    if (kind === 'trip') {
      const c = store.get(t.link.id);
      if (c && statusOf(c) === 'draft') {
        toast('Marked as done', { actions: [{ label: 'Mark claim submitted', fn: () => { setTripStatus(c.id, 'submitted'); toast('Claim marked submitted'); } }, { label: 'Undo', fn: undo }], duration: 8000 });
        return;
      }
    }
    let msg = 'Marked as done';
    if (res.created) { const r = relDay(res.created.due_date); msg = `Done · next one ${r === 'Tomorrow' ? 'tomorrow' : 'on ' + r}`; }
    toast(msg, { actionLabel: 'Undo', action: undo });
  } else {
    toast('Marked as not done', { actionLabel: 'Undo', action: undo });
  }
}

export function moveToToday(ids) {
  const today = todayYmd();
  const snaps = ids.map(id => store.snapshot(id)).filter(Boolean);
  snaps.forEach(s => {
    const patch = { due_date: today };
    if (s.remind && s.remind !== 'custom' && s.remind !== 'none') patch.remind_at = computeRemindAt({ ...s, due_date: today });
    store.update(s.id, patch);
  });
  toast(`Moved ${snaps.length === 1 ? '1 task' : snaps.length + ' tasks'} to today`, { actionLabel: 'Undo', action: () => snaps.forEach(s => store.restore(s)) });
}
