// To do: your tasks, follow-ups on team work, and points set for a day. One toolbar to filter.
import * as store from '../store.js';
import { esc, icon } from '../ui.js';
import { relDay, fmtDate, ymd, addDays, parseYmd, DOW_S, MON_S } from '../dates.js';
import { byTime, isOverdue, PRIO_RANK, sourceOf } from '../tasks.js';
import { taskRow, pointsRow, pageHead, empty } from '../components.js';
import { moveToToday } from '../actions.js';
import { pointDays, namesLabel } from '../pointsdata.js';
import { pickerHTML } from '../picker.js';
import { filterCats, catOptions } from '../cats.js';

const st = { seg: 'today', q: '', high: false, cat: 'all', showDone: false };
const SEGS = [['today', 'Today'], ['upcoming', 'Upcoming'], ['anytime', 'No date'], ['done', 'Done']];

const timedFirst = (a, b) => (a.due_time ? 0 : 1) - (b.due_time ? 0 : 1) || byTime(a, b);
const dayLabel = (d, today) => {
  const x = parseYmd(d);
  const base = `${DOW_S[x.getDay()]} ${x.getDate()} ${MON_S[x.getMonth()]}`;
  return d === today ? `Today · ${base}` : d === addDays(today, 1) ? `Tomorrow · ${base}` : base;
};
const pointsHref = d => (d.people.length ? `#/points/${d.people[0]}` : '#/points');

function group(label, rows, opts = {}) {
  if (!rows.length) return '';
  return `<section class="grp"><h2 class="grp-h${opts.red ? ' red' : ''}">${esc(label)} <span class="n">· ${opts.count ?? rows.length}</span>${opts.extra || ''}</h2><div class="box">${rows.join('')}</div>${opts.after || ''}</section>`;
}

export function render(ctx) {
  const today = ctx.today;
  const jump = sessionStorage.getItem('stardesk.seg');
  if (jump) { st.seg = SEGS.some(s => s[0] === jump) ? jump : 'today'; sessionStorage.removeItem('stardesk.seg'); }
  const all = store.list('task');
  const open = all.filter(t => !t.done);
  const q = st.q.trim().toLowerCase();
  const match = t => (!st.high || t.priority === 'high')
    && (st.cat === 'all' || (t.category || '') === st.cat)
    && (!q || `${t.title} ${t.notes || ''} ${t.category || ''}`.toLowerCase().includes(q));
  const pdays = pointDays();
  const pMatch = d => st.cat === 'all' && (!st.high || d.high) && (!q || `pfd points discuss ${namesLabel(d.people)}`.toLowerCase().includes(q));
  const pRow = (d, mode = 'time', late = false) => pointsRow(d, { names: namesLabel(d.people), href: pointsHref(d), mode, late });

  const overdueAll = open.filter(t => isOverdue(t, today));
  const pLateAll = pdays.filter(d => d.date < today);
  const counts = {
    today: open.filter(t => t.due_date && t.due_date <= today).length + pdays.filter(d => d.date <= today).length,
    upcoming: open.filter(t => t.due_date && t.due_date > today).length + pdays.filter(d => d.date > today).length,
    anytime: open.filter(t => !t.due_date).length,
    done: null
  };
  const cats = filterCats(['task']).filter(n => all.some(t => (t.category || '') === n));
  if (st.cat !== 'all' && !cats.includes(st.cat)) st.cat = 'all';

  const shown = all.filter(match);
  const sOpen = shown.filter(t => !t.done);
  let body = '';
  if (st.seg === 'today') {
    const od = sOpen.filter(t => isOverdue(t, today)).sort((a, b) => a.due_date.localeCompare(b.due_date) || byTime(a, b));
    const pod = pLateAll.filter(pMatch);
    const odRows = [...od.map(t => taskRow(t, { mode: 'date', today })), ...pod.map(d => pRow(d, 'date', true))];
    const td = sOpen.filter(t => t.due_date === today);
    const pt = pdays.find(d => d.date === today && pMatch(d));
    const items = td.map(t => ({ hm: t.due_time || '99:99', html: taskRow(t, { mode: 'time', today }) }));
    if (pt) items.push({ hm: pt.remind ? '10:00' : '99:99', html: pRow(pt) });
    items.sort((a, b) => a.hm.localeCompare(b.hm));
    const doneToday = shown.filter(t => t.done && t.due_date === today);
    const doneRows = st.showDone ? doneToday.sort(timedFirst).map(t => taskRow(t, { mode: 'time', today })) : [];
    const after = doneToday.length ? `<button type="button" class="more-done" data-act="showDone" aria-expanded="${st.showDone}"><span class="ok">${icon('check')}</span>${doneToday.length} done today · ${st.showDone ? 'Hide' : 'Show'}</button>` : '';
    body = group('Overdue', odRows, { red: true, extra: od.length > 1 ? '<button type="button" class="btn ghost sm" data-act="moveAll">Move all to today</button>' : '' })
      + (items.length || doneRows.length ? group(dayLabel(today, today), [...items.map(i => i.html), ...doneRows], { count: items.length, after }) : (after ? `<section class="grp">${after}</section>` : ''));
  } else if (st.seg === 'upcoming') {
    const groups = new Map();
    const add = (d, hm, html) => { if (!groups.has(d)) groups.set(d, []); groups.get(d).push({ hm, html }); };
    for (const t of sOpen.filter(t => t.due_date && t.due_date > today)) add(t.due_date, t.due_time || '99:99', taskRow(t, { mode: 'time', today }));
    for (const d of pdays.filter(d => d.date > today && pMatch(d))) add(d.date, d.remind ? '10:00' : '99:99', pRow(d));
    body = [...groups.entries()].sort((a, b) => a[0].localeCompare(b[0]))
      .map(([d, xs]) => group(dayLabel(d, today), xs.sort((a, b) => a.hm.localeCompare(b.hm)).map(x => x.html))).join('');
  } else if (st.seg === 'anytime') {
    const items = sOpen.filter(t => !t.due_date).sort((a, b) => (PRIO_RANK[a.priority] ?? 3) - (PRIO_RANK[b.priority] ?? 3) || (a.created_at || '').localeCompare(b.created_at || ''));
    body = group('No date', items.map(t => taskRow(t, { mode: 'none', today })));
  } else {
    const items = shown.filter(t => t.done).sort((a, b) => (b.done_at || '').localeCompare(a.done_at || '')).slice(0, 300);
    const groups = new Map();
    for (const t of items) {
      const d = t.done_at ? ymd(new Date(t.done_at)) : 'unknown';
      const label = d === 'unknown' ? 'Earlier' : (relDay(d) === 'Today' ? 'Finished today' : relDay(d) === 'Yesterday' ? 'Finished yesterday' : `Finished ${fmtDate(d)}`);
      if (!groups.has(d)) groups.set(d, { label, items: [] });
      groups.get(d).items.push(t);
    }
    body = [...groups.values()].map(g => group(g.label, g.items.map(t => taskRow(t, { mode: 'date', today })))).join('');
  }

  const filtered = q || st.high || st.cat !== 'all';
  if (!body) {
    if (filtered) body = empty('Nothing matches', 'Try another word or clear the filters.', '<button type="button" class="btn sm" data-act="clear">Clear filters</button>');
    else {
      const E = {
        today: ['All clear for today', 'Nothing due today and nothing overdue.'],
        upcoming: ['Nothing scheduled ahead', 'Tasks, follow-ups and points with a future date show up here.'],
        anytime: ['No undated tasks', 'Tasks without a date show up here.'],
        done: ['Nothing finished yet', 'Finished tasks show up here.']
      }[st.seg];
      body = empty(E[0], E[1]);
    }
  }

  // side: what each tag means, and the next few days
  const until = addDays(today, 7);
  const soon = [];
  for (const t of open) if (t.due_date && t.due_date > today && t.due_date <= until) soon.push({ d: t.due_date, hm: t.due_time || '99:99', html: `<button type="button" class="cu" data-act="edit" data-id="${t.id}"><i class="${t.priority === 'high' ? 'h' : sourceOf(t) === 'team' ? 'b' : t.link && (t.link.kind === 'claim' || t.link.kind === 'trip') ? 't' : t.link && t.link.kind === 'point' ? 'p' : ''}"></i><span class="t">${esc(t.title)}</span>${t.priority === 'high' ? '<span class="hi">HIGH</span>' : ''}</button>` });
  for (const d of pdays) if (d.date > today && d.date <= until) soon.push({ d: d.date, hm: '10:00', html: `<a class="cu" href="${pointsHref(d)}"><i class="p"></i><span class="t">PFD with ${esc(namesLabel(d.people))} · ${d.count}</span></a>` });
  soon.sort((a, b) => a.d.localeCompare(b.d) || a.hm.localeCompare(b.hm));
  let soonHtml = '', lastD = '';
  for (const s of soon.slice(0, 8)) {
    if (s.d !== lastD) { const x = parseYmd(s.d); soonHtml += `<div class="cu-day">${s.d === addDays(today, 1) ? 'TOMORROW' : `${DOW_S[x.getDay()]} ${x.getDate()}`.toUpperCase()}</div>`; lastD = s.d; }
    soonHtml += s.html;
  }
  const aside = `<aside class="stack hide-phone" aria-label="About this list">
      ${st.seg !== 'upcoming' ? `<section class="side-card"><h2 class="big-h">Coming up</h2>${soonHtml ? `<div class="cu-list">${soonHtml}</div>` : '<p class="hint">Nothing in the next seven days.</p>'}</section>` : ''}
      <section class="side-card"><h2 class="big-h">In this list</h2>
        <div class="legend-list">
          <div><b>YOURS</b><span>Tasks you add</span></div>
          <div><b style="color:var(--blu)">TEAM</b><span>A follow-up on the due date of work you gave</span></div>
          <div><b style="color:var(--pur)">PFD</b><span>Points set to discuss on that day, and follow-ups after a talk</span></div>
          <div><b style="color:var(--teal)">CLAIM</b><span>The travel claim to submit, on the 1st working day of each month</span></div>
          <div><b style="color:var(--ort)">HIGH</b><span>Only two levels: High or normal</span></div>
        </div>
      </section>
    </aside>`;

  const highN = open.filter(t => t.priority === 'high').length;
  const lateN = overdueAll.length + pLateAll.length;
  const subHtml = `${open.length} OPEN${lateN ? ` · <span class="red">${lateN} OVERDUE</span>` : ''}${highN ? ` · ${highN} HIGH` : ''}`;
  return `
  ${pageHead({ title: 'To do', subHtml, action: `<button type="button" class="hadd" data-act="newTask" aria-label="New task">${icon('plus')}<span class="hide-phone">New task</span></button>` })}
  <div class="page">
    <div class="bar" role="group" aria-label="Show and filter">
      <div class="segs" role="group" aria-label="Show">
        ${SEGS.map(([k, l]) => `<button type="button" class="${k === 'today' && lateN ? 'warn' : ''}" data-act="seg" data-v="${k}" aria-pressed="${st.seg === k}">${l}${counts[k] !== null ? ` <span class="n">${counts[k]}</span>` : ''}</button>`).join('')}
      </div>
      <button type="button" class="tgl" data-act="high" aria-pressed="${st.high}">${icon('flag')}High only</button>
      ${cats.length ? `${pickerHTML({ id: 'tk-cat', value: st.cat, options: catOptions(cats), label: 'Category', cls: `chip-pk${st.cat !== 'all' ? ' on' : ''}` })}` : ''}
      <label class="search">${icon('search')}<span class="vh">Search tasks</span><input id="tk-q" type="search" value="${esc(st.q)}" placeholder="Search tasks and notes" autocomplete="off"></label>
      ${filtered ? '<button type="button" class="btn ghost sm" data-act="clear">Clear</button>' : ''}
    </div>
    <div class="cols" style="margin-top:26px">
      <div class="stack" style="gap:0">${body}</div>
      ${aside}
    </div>
  </div>`;
}

export const actions = {
  seg(el) { st.seg = el.dataset.v; st.showDone = false; return true; },
  high() { st.high = !st.high; return true; },
  showDone() { st.showDone = !st.showDone; return true; },
  clear() { st.q = ''; st.high = false; st.cat = 'all'; return true; },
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
