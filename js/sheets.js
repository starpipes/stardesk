// The "task details" sheet and the "remind me later" sheet.
import * as store from './store.js';
import { esc, icon, toast, openSheet, closeSheet } from './ui.js';
import { todayYmd, addDays, startOfWeek, combine, toLocalInput, fromLocalInput, fmtTime, fmtDate, hmOf, ymd, diffDays, DOW_S, fmtWhen } from './dates.js';
import { REPEAT, computeRemindAt, snooze, whenLabel } from './tasks.js';
import { maybeAsk } from './reminders.js';
import { pickerHTML, setPickerOptions } from './picker.js';
import { catChipsHTML, mountCatChips } from './cats.js';
import { showMonth as showClaimMonth } from './views/claims.js';

export function openTaskSheet(id, defaults = {}) {
  const t = id ? store.get(id) : null;
  if (id && !t) return;
  const today = todayYmd();
  const v = t ? { ...t } : {
    title: defaults.title || '', notes: '', due_date: defaults.due_date === undefined ? today : defaults.due_date,
    due_time: '', remind: 'none', remind_at: null, priority: '', category: '', repeat: 'none'
  };
  const nextMon = addDays(startOfWeek(today), 7);
  const dateChips = [['Today', today], ['Tomorrow', addDays(today, 1)], ['Next week', nextMon], ['No date', '']];
  const html = `
  <form class="tf" novalidate>
    <div class="sh-top" style="margin-bottom:0"><h2>${t ? 'Task details' : 'New task'}</h2><button type="button" class="ibtn" data-s="close" aria-label="Close">${icon('x')}</button></div>
    <label class="fl"><span>Task</span><textarea class="inp" name="title" id="tf-title" rows="2" placeholder="What needs doing?">${esc(v.title)}</textarea></label>
    <div class="fl"><span id="tf-dl">Date</span>
      <div class="chips-row" role="group" aria-labelledby="tf-dl">${dateChips.map(([l, d]) => `<button type="button" class="chip" data-s="date" data-v="${d}" aria-pressed="${(v.due_date || '') === d}">${l}</button>`).join('')}</div>
      <input class="inp" type="date" name="due_date" value="${v.due_date || ''}" aria-label="Pick a date">
    </div>
    <div class="grid2">
      <label class="fl"><span>Time</span><input class="inp" type="time" name="due_time" value="${v.due_time || ''}"></label>
      <div class="fl"><span>Reminder</span>${pickerHTML({ name: 'remind', value: 'none', options: [{ value: 'none', label: 'No reminder' }], label: 'Reminder' })}</div>
    </div>
    <label class="fl" data-s="custom" ${v.remind === 'custom' ? '' : 'hidden'}><span>Remind me at</span><input class="inp" type="datetime-local" name="remind_custom" value="${v.remind_at ? toLocalInput(new Date(v.remind_at)) : ''}"></label>
    <div class="fl"><span id="tf-pl">Priority</span><div class="segc" role="radiogroup" aria-labelledby="tf-pl">${[['high', 'High'], ['', 'Normal']].map(([k, l]) => `<label><input type="radio" name="priority" value="${k}" ${(v.priority === 'high' ? 'high' : '') === k ? 'checked' : ''}><span>${l}</span></label>`).join('')}</div></div>
    <div class="fl"><span id="tf-cl">Category</span>${catChipsHTML(v.category || '', 'tf-cl')}</div>
    <div class="fl"><span>Repeat</span>${pickerHTML({ name: 'repeat', value: v.repeat || 'none', options: Object.entries(REPEAT).map(([k, l]) => ({ value: k, label: l })), label: 'Repeat' })}</div>
    <label class="fl"><span>Notes</span><textarea class="inp" name="notes" rows="3" placeholder="Details, amounts, who to call…">${esc(v.notes || '')}</textarea></label>
    <p class="ferr" data-s="err" role="alert" hidden></p>
    <div class="sh-acts">
      ${t ? `<button type="button" class="btn danger" data-s="delete">${icon('trash')}Delete</button>` : ''}
      ${t && t.link && (t.link.kind === 'claim' || t.link.kind === 'trip') ? `<button type="button" class="btn" data-s="claim">${icon('receipt')}Open claim</button>` : ''}
      <span class="sp"></span>
      <button type="button" class="btn" data-s="close">Cancel</button>
      <button type="submit" class="btn primary">${t ? 'Save' : 'Add task'}</button>
    </div>
  </form>`;

  openSheet(html, {
    label: t ? 'Task details' : 'New task',
    focus: t ? null : '#tf-title',
    onMount(el) {
      const form = el.querySelector('form');
      const f = form.elements;
      const customWrap = el.querySelector('[data-s="custom"]');
      const err = el.querySelector('[data-s="err"]');
      let remindVal = v.remind || 'none';
      let remindTouched = !!(t && t.remind && t.remind !== 'none');

      const fill = () => {
        const hasDate = !!f.due_date.value, hasTime = !!f.due_time.value;
        const opts = [['none', 'No reminder']];
        if (hasDate) {
          opts.push(['at', hasTime ? 'At the time' : 'On the day, 9:30 AM']);
          if (hasTime) opts.push(['m15', '15 minutes before'], ['h1', '1 hour before']);
          opts.push(['d1', hasTime ? 'The day before' : 'The day before, 9:30 AM']);
        }
        opts.push(['custom', 'Pick a date and time']);
        if (!opts.some(o => o[0] === remindVal)) remindVal = hasDate ? 'at' : 'custom';
        setPickerOptions(f.remind.closest('.pk'), opts.map(([k, l]) => ({ value: k, label: l })), remindVal);
        customWrap.hidden = remindVal !== 'custom';
        el.querySelectorAll('[data-s="date"]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.v === f.due_date.value)));
      };
      fill();
      mountCatChips(el);

      el.querySelectorAll('[data-s="date"]').forEach(b => b.addEventListener('click', () => { f.due_date.value = b.dataset.v; if (!b.dataset.v) f.due_time.value = ''; fill(); }));
      f.due_date.addEventListener('change', fill);
      f.due_time.addEventListener('change', () => {
        if (f.due_time.value && !f.due_date.value) f.due_date.value = today;
        if (f.due_time.value && remindVal === 'none' && !remindTouched) remindVal = 'at';
        fill();
      });
      f.remind.addEventListener('change', () => {
        remindVal = f.remind.value; remindTouched = true;
        customWrap.hidden = remindVal !== 'custom';
        if (remindVal === 'custom' && !f.remind_custom.value) {
          const d = f.due_date.value ? combine(f.due_date.value, f.due_time.value || '09:30') : combine(addDays(today, 1), '09:30');
          f.remind_custom.value = toLocalInput(d);
        }
      });
      f.title.addEventListener('keydown', e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); form.requestSubmit(); } });

      const del = el.querySelector('[data-s="delete"]');
      if (del) del.addEventListener('click', () => {
        const snap = store.snapshot(t.id);
        store.remove(t.id);
        closeSheet();
        toast('Task deleted', { actionLabel: 'Undo', action: () => store.restore(snap) });
      });
      const oc = el.querySelector('[data-s="claim"]');
      if (oc) oc.addEventListener('click', () => {
        const trip = t.link.kind === 'trip';
        if (!trip) showClaimMonth(t.link.month);
        // close first; once the sheet's history step is undone, go to the claims screen
        window.addEventListener('popstate', () => { location.hash = trip ? `#/claims/trip/${t.link.id}` : '#/claims'; }, { once: true });
        closeSheet();
      });

      form.addEventListener('submit', e => {
        e.preventDefault();
        const showErr = (msg, field) => { err.textContent = msg; err.hidden = false; field && field.focus(); };
        const title = f.title.value.trim();
        if (!title) return showErr('Please type what the task is.', f.title);
        const due_date = f.due_date.value || null;
        const fields = {
          title, notes: f.notes.value.trim(), due_date, due_time: due_date ? (f.due_time.value || null) : null,
          priority: (form.querySelector('[name="priority"]:checked') || {}).value || null,
          category: f.category.value.trim(), repeat: f.repeat.value, remind: remindVal
        };
        if (fields.repeat !== 'none' && !due_date) return showErr('A repeating task needs a date.', f.due_date);
        if (remindVal === 'custom') {
          const d = fromLocalInput(f.remind_custom.value);
          if (!d) return showErr('Pick when to remind you.', f.remind_custom);
          fields.remind_at = d.toISOString();
        } else fields.remind_at = computeRemindAt(fields);
        if (fields.repeat !== 'none') fields.anchor = +due_date.slice(8);
        if (t) {
          store.update(t.id, fields);
          toast('Saved');
        } else {
          const r = store.create('task', { ...fields, done: false });
          toast(`Task added · ${whenLabel(r)}`, { actionLabel: 'Undo', action: () => store.remove(r.id) });
        }
        if (fields.remind_at) maybeAsk();
        closeSheet();
      });
    }
  });
}

function snoozeOptions() {
  const now = new Date();
  const today = todayYmd();
  const out = [];
  out.push({ label: 'In 1 hour', at: new Date(Math.ceil((now.getTime() + 3600000) / 300000) * 300000) });
  const eve = combine(today, '18:00');
  const night = combine(today, '20:00');
  if (now.getTime() < eve.getTime() - 1800000) out.push({ label: 'This evening', at: eve });
  else if (now.getTime() < night.getTime() - 1800000) out.push({ label: 'Tonight', at: night });
  out.push({ label: 'Tomorrow morning', at: combine(addDays(today, 1), '09:30') });
  let nextWeek = addDays(startOfWeek(today), 7);
  if (nextWeek === addDays(today, 1)) nextWeek = addDays(nextWeek, 7);
  out.push({ label: 'Next week', at: combine(nextWeek, '09:30') });
  return out.map(o => {
    const n = diffDays(today, ymd(o.at));
    const day = n === 0 ? '' : (n < 7 ? `${DOW_S[o.at.getDay()]}, ` : `${fmtDate(ymd(o.at))}, `);
    return { ...o, when: day + fmtTime(hmOf(o.at)) };
  });
}

export function openSnoozeSheet(id) {
  const t = store.get(id);
  if (!t) return;
  const opts = snoozeOptions();
  const html = `
  <div class="sh-top"><div><h2>Remind me later</h2><div class="sub">${esc(t.title)}</div></div><button type="button" class="ibtn" data-s="close" aria-label="Close">${icon('x')}</button></div>
  <div class="opts">
    ${opts.map((o, i) => `<button type="button" class="opt" data-s="opt" data-i="${i}"><span>${o.label}</span><small>${o.when}</small></button>`).join('')}
    <button type="button" class="opt dashed" data-s="pick">${icon('calendar')}<span>Pick date and time</span></button>
    <div class="pick" data-s="pickrow" hidden><input class="inp" type="datetime-local" aria-label="Remind me at" value="${toLocalInput(combine(addDays(todayYmd(), 1), '09:30'))}"><button type="button" class="btn primary" data-s="set">Set</button></div>
  </div>
  <button type="button" class="btn ghost full" data-s="close" style="margin-top:8px">Cancel</button>`;
  const apply = when => {
    const undo = snooze(id, when);
    closeSheet();
    maybeAsk();
    toast(`Reminder set · ${fmtWhen(when)}`, { actionLabel: 'Undo', action: undo });
  };
  openSheet(html, {
    label: 'Remind me later',
    onMount(el) {
      el.querySelectorAll('[data-s="opt"]').forEach(b => b.addEventListener('click', () => apply(opts[+b.dataset.i].at)));
      const row = el.querySelector('[data-s="pickrow"]');
      el.querySelector('[data-s="pick"]').addEventListener('click', () => { row.hidden = false; row.querySelector('input').focus(); });
      el.querySelector('[data-s="set"]').addEventListener('click', () => {
        const d = fromLocalInput(row.querySelector('input').value);
        if (d) apply(d);
      });
    }
  });
}
