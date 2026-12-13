// My tasks: every task, with views, search and filters.
import * as store from '../store.js';
import { esc, icon } from '../ui.js';
import { relDay, fmtDate, ymd, plural, addDays } from '../dates.js';
import { byTime, byDateTime, isOverdue, PRIO_RANK } from '../tasks.js';
import { taskRow, pageHead, empty } from '../components.js';
import { moveToToday } from '../actions.js';

const st = { seg: 'today', q: '', prio: 'all', cat: 'all' };
const SEGS = [['today', 'Today'], ['upcoming', 'Upcoming'], ['anytime', 'No date'], ['all', 'All open'], ['done', 'Done']];

function group(label, items, opts = {}) {
  if (!items.length) return '';
  return `<section class="grp"><div class="grp-h${opts.red ? ' red' : ''}">${esc(label)} <span class="n">${items.length}</span>${opts.extra || ''}</div><div class="list">${items.map(t => taskRow(t, { mode: opts.mode || 'date', today: opts.today })).join('')}</div></section>`;
}

export function render(ctx) {
  const today = ctx.today;
  const jump = sessionStorage.getItem('stardesk.seg');
  if (jump) { st.seg = jump; sessionStorage.removeItem('stardesk.seg'); }
  const all = store.list('task');
  const open = all.filter(t => !t.done);
  const overdueAll = open.filter(t => isOverdue(t, today));
  const q = st.q.trim().toLowerCase();
  const match = t => (st.prio === 'all' || (t.priority || 'none') === st.prio)
    && (st.cat === 'all' || (t.category || '') === st.cat)
    && (!q || `${t.title} ${t.notes || ''} ${t.category || ''}`.toLowerCase().includes(q));

  const counts = {
    today: open.filter(t => t.due_date && t.due_date <= today).length,
    upcoming: open.filter(t => t.due_date && t.due_date > today).length,
    anytime: open.filter(t => !t.due_date).length,
    all: open.length,
    done: all.filter(t => t.done).length
  };
  const cats = [...new Set(all.map(t => t.category).filter(Boolean))].sort();
  if (st.cat !== 'all' && !cats.includes(st.cat)) st.cat = 'all';

  const shown = all.filter(match);
  const sOpen = shown.filter(t => !t.done);
  let body = '';
  if (st.seg === 'today') {
    const od = sOpen.filter(t => isOverdue(t, today)).sort(byDateTime);
    const td = shown.filter(t => t.due_date === today).sort((a, b) => (a.done ? 1 : 0) - (b.done ? 1 : 0) || byTime(a, b));
    body = group('Overdue', od, { red: true, today, extra: od.length > 1 ? '<button type="button" class="btn ghost sm" data-act="moveAll">Move all to today</button>' : '' })
      + group(`Today · ${fmtDate(today)}`, td, { mode: 'time', today });
  } else if (st.seg === 'upcoming' || st.seg === 'all') {
    const items = (st.seg === 'all' ? sOpen : sOpen.filter(t => t.due_date && t.due_date > today)).slice().sort(byDateTime);
    const groups = new Map();
    for (const t of items) {
      let key, label, red = false;
      if (!t.due_date) { key = 'zz'; label = 'No date'; }
      else if (t.due_date < today) { key = '0'; label = 'Overdue'; red = true; }
      else { key = t.due_date; label = t.due_date === today ? `Today · ${fmtDate(today)}` : (t.due_date === addDays(today, 1) ? `Tomorrow · ${fmtDate(t.due_date)}` : fmtDate(t.due_date)); }
      if (!groups.has(key)) groups.set(key, { label, red, items: [] });
      groups.get(key).items.push(t);
    }
    body = [...groups.entries()].sort((a, b) => a[0].localeCompare(b[0]))
      .map(([k, g]) => group(g.label, g.items, { red: g.red, today, mode: k === 'zz' || k === '0' ? 'date' : 'time' })).join('');
  } else if (st.seg === 'anytime') {
    const items = sOpen.filter(t => !t.due_date).sort((a, b) => (PRIO_RANK[a.priority] ?? 3) - (PRIO_RANK[b.priority] ?? 3) || (a.created_at || '').localeCompare(b.created_at || ''));
    body = group('No date', items, { today, mode: 'none' });
  } else {
    const items = shown.filter(t => t.done).sort((a, b) => (b.done_at || '').localeCompare(a.done_at || '')).slice(0, 300);
    const groups = new Map();
    for (const t of items) {
      const d = t.done_at ? ymd(new Date(t.done_at)) : 'unknown';
      const label = d === 'unknown' ? 'Earlier' : (relDay(d) === 'Today' ? 'Finished today' : relDay(d) === 'Yesterday' ? 'Finished yesterday' : `Finished ${fmtDate(d)}`);
      if (!groups.has(d)) groups.set(d, { label, items: [] });
      groups.get(d).items.push(t);
    }
    body = [...groups.values()].map(g => group(g.label, g.items, { today })).join('');
  }

  const filtered = q || st.prio !== 'all' || st.cat !== 'all';
  if (!body) {
    if (filtered) body = `<div style="margin-top:22px">${empty('No tasks match', 'Try another word or clear the filters.', '<button type="button" class="btn sm" data-act="clear">Clear filters</button>')}</div>`;
    else {
      const E = {
        today: ['All clear for today', 'Nothing due today and nothing overdue.'],
        upcoming: ['Nothing scheduled ahead', 'Tasks with a future date show up here.'],
        anytime: ['No undated tasks', 'Tasks without a date show up here.'],
        all: ['No open tasks', 'Add one with the + button.'],
        done: ['Nothing finished yet', 'Finished tasks show up here.']
      }[st.seg];
      body = `<div style="margin-top:22px">${empty(E[0], E[1])}</div>`;
    }
  }

  const sub = `${plural(open.length, 'open task')}${overdueAll.length ? ` · ${overdueAll.length} overdue` : ''}`;
  const prios = [['all', 'Any priority'], ['high', 'High'], ['medium', 'Medium'], ['low', 'Low'], ['none', 'No priority']];
  return `
  ${pageHead({ title: 'My tasks', sub, action: `<button type="button" class="hadd" data-act="newTask" aria-label="New task">${icon('plus')}<span class="hide-phone">New task</span></button>` })}
  <div class="page narrow">
    <div class="tools">
      <label class="search">${icon('search')}<span class="vh">Search tasks</span><input id="tk-q" type="search" value="${esc(st.q)}" placeholder="Search tasks, notes, categories" autocomplete="off"></label>
      <div class="row-scroll" role="group" aria-label="Show">
        ${SEGS.map(([k, l]) => `<button type="button" class="chip seg${k === 'today' && overdueAll.length ? ' red' : ''}" data-act="seg" data-v="${k}" aria-pressed="${st.seg === k}">${l} <span class="n">${counts[k]}</span></button>`).join('')}
      </div>
      <div class="row-scroll" role="group" aria-label="Filter">
        ${prios.map(([k, l]) => `<button type="button" class="chip" data-act="prio" data-v="${k}" aria-pressed="${st.prio === k}">${l}</button>`).join('')}
        ${cats.length ? `<label><span class="vh">Category</span><select class="chip-sel" id="tk-cat"><option value="all">All categories</option>${cats.map(c => `<option value="${esc(c)}" ${st.cat === c ? 'selected' : ''}>${esc(c)}</option>`).join('')}</select></label>` : ''}
        ${filtered ? '<button type="button" class="btn ghost sm" data-act="clear">Clear</button>' : ''}
      </div>
    </div>
    ${body}
  </div>`;
}

export const actions = {
  seg(el) { st.seg = el.dataset.v; return true; },
  prio(el) { st.prio = el.dataset.v; return true; },
  clear() { st.q = ''; st.prio = 'all'; st.cat = 'all'; return true; },
  moveAll() { moveToToday(store.list('task').filter(t => isOverdue(t)).map(t => t.id)); }
};

let qTimer = null;
export function onInput(e, ctx) {
  if (e.target.id !== 'tk-q') return;
  st.q = e.target.value;
  clearTimeout(qTimer);
  qTimer = setTimeout(() => ctx.render(), 120);
}
export function onChange(e, ctx) {
  if (e.target.id === 'tk-cat') { st.cat = e.target.value; ctx.render(); }
}
