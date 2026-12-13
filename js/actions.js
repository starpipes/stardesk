// Task actions shared by every screen.
import * as store from './store.js';
import { setDone, computeRemindAt } from './tasks.js';
import { toast } from './ui.js';
import { relDay, todayYmd } from './dates.js';

export function toggleTask(id) {
  const t = store.get(id);
  if (!t) return;
  const wasDone = !!t.done;
  const res = setDone(id, !wasDone);
  if (!res) return;
  if (!wasDone) {
    navigator.vibrate?.(12);
    let msg = 'Marked as done';
    if (res.created) { const r = relDay(res.created.due_date); msg = `Done · next one ${r === 'Tomorrow' ? 'tomorrow' : 'on ' + r}`; }
    toast(msg, { actionLabel: 'Undo', action: res.undo });
  } else {
    toast('Marked as not done', { actionLabel: 'Undo', action: res.undo });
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
