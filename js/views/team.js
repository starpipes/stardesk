// Work allocation: work given to the team. You update the status; each due date
// puts a follow-up into My tasks (10:00 AM on the due date).
import * as store from '../store.js';
import { esc, icon, toast, openSheet, closeSheet } from '../ui.js';
import { todayYmd, addDays, startOfWeek, diffDays, dm, ymd, plural, fmtDate } from '../dates.js';
import { PRIO, PRIO_RANK } from '../tasks.js';
import { pageHead, empty } from '../components.js';
import { avatar, listPeople, person, personOptions, openPersonSheet, byName } from '../people.js';
import { syncLinked, removeLinked, undoable } from '../links.js';

export const STATUS = {
  not_started: ['Not started', '#EEF2F7', '#3D4757'],
  in_progress: ['In progress', '#E6EEF9', '#0155AE'],
  waiting: ['Waiting', '#FBF0DF', '#9A5800'],
  done: ['Done', '#E3F5EC', '#12805C']
};
const NEXT = { not_started: 'in_progress', in_progress: 'waiting', waiting: 'done', done: 'not_started' };
export const CATS = {
  'Odoo': ['#EEEAFB', '#5B3FC4'], 'Accounting': ['#E6EEF9', '#0155AE'], 'GST and tax': ['#E2F3F1', '#086C62'],
  'Audit': ['#FBF0DF', '#9A5800'], 'Banking': ['#FBE7EE', '#B42350'], 'MIS': ['#EEF2F7', '#3D4757']
};
export const catColor = c => CATS[c] || ['#EEF2F7', '#3D4757'];
const PRIO_FG = { high: '#B42318', medium: '#9A5800', low: '#5B6575' };
const TONE = { late: ['#FDE8E7', '#B42318'], today: ['#FBF0DF', '#9A5800'], done: ['#E3F5EC', '#12805C'], plain: ['#EEF2F7', '#3D4757'] };
const SEGS = [['open', 'Open'], ['overdue', 'Overdue'], ['week', 'This week'], ['done', 'Done'], ['all', 'All']];
const SORTS = [['due', 'Sort: due date'], ['prio', 'Sort: priority'], ['person', 'Sort: person'], ['start', 'Sort: start date']];

const st = { seg: 'open', person: 'all', cat: 'all', prio: 'all', status: 'all', sort: 'due', q: '' };

const statusOf = w => (STATUS[w.status] ? w.status : 'not_started');
export const isLate = (w, today = todayYmd()) => statusOf(w) !== 'done' && !!w.due_date && w.due_date < today;
export const openWork = () => store.list('work').filter(w => statusOf(w) !== 'done');

function dueTag(w, today) {
  if (statusOf(w) === 'done') return [`Done${w.done_at ? ' ' + dm(ymd(new Date(w.done_at))) : ''}`, TONE.done];
  if (!w.due_date) return ['No due date', TONE.plain];
  const n = diffDays(today, w.due_date);
  if (n < 0) return [`${-n}d late`, TONE.late];
  if (n === 0) return ['Due today', TONE.today];
  if (n === 1) return ['Due tomorrow', TONE.plain];
  return [`Due ${dm(w.due_date)}`, TONE.plain];
}

// ---------- follow-up task in My tasks ----------
export function syncFollowup(w, reopen = false) {
  if (!w.due_date) { syncLinked(w, 'followup', null); return; }
  const p = person(w.person_id);
  syncLinked(w, 'followup', {
    title: `Follow up: ${w.title}${p ? ` (${p.name})` : ''}`,
    due_date: w.due_date, due_time: '10:00', remind: 'at',
    category: 'Work allocation', priority: w.priority === 'high' ? 'high' : null,
    notes: [p ? `Work given to ${p.name}.` : '', w.notes || ''].filter(Boolean).join('\n'),
    done: statusOf(w) === 'done' ? true : (reopen ? false : undefined)
  });
}

function setStatus(id, status) {
  const w = store.get(id);
  if (!w) return null;
  const was = statusOf(w);
  return undoable(id, () => {
    const r = store.update(id, { status, done_at: status === 'done' ? new Date().toISOString() : null });
    syncFollowup(r, was === 'done' && status !== 'done');
  }).undo;
}

// ---------- the list ----------
function filtered(all, today) {
  const q = st.q.trim().toLowerCase();
  const weekEnd = addDays(startOfWeek(today), 6);
  return all.filter(w => {
    const s = statusOf(w);
    if (st.seg === 'open' && s === 'done') return false;
    if (st.seg === 'overdue' && !isLate(w, today)) return false;
    if (st.seg === 'week' && (s === 'done' || !w.due_date || w.due_date > weekEnd)) return false;
    if (st.seg === 'done' && s !== 'done') return false;
    if (st.person !== 'all' && w.person_id !== st.person) return false;
    if (st.cat !== 'all' && (w.category || '') !== st.cat) return false;
    if (st.prio !== 'all' && (w.priority || 'medium') !== st.prio) return false;
    if (st.status !== 'all' && s !== st.status) return false;
    if (q) {
      const p = person(w.person_id);
      if (!`${w.title} ${w.notes || ''} ${w.category || ''} ${p ? p.name : ''}`.toLowerCase().includes(q)) return false;
    }
    return true;
  });
}

function sorter() {
  const byDue = (a, b) => (a.due_date || '9999').localeCompare(b.due_date || '9999');
  const doneLast = (a, b) => (statusOf(a) === 'done' ? 1 : 0) - (statusOf(b) === 'done' ? 1 : 0);
  const pr = w => PRIO_RANK[w.priority || 'medium'] ?? 1;
  const nm = w => ((person(w.person_id) || {}).name || '~').toLowerCase();
  return (a, b) => doneLast(a, b) || ({
    due: () => byDue(a, b) || pr(a) - pr(b),
    prio: () => pr(a) - pr(b) || byDue(a, b),
    person: () => nm(a).localeCompare(nm(b)) || byDue(a, b),
    start: () => (a.start_date || '9999').localeCompare(b.start_date || '9999') || byDue(a, b)
  }[st.sort] || (() => byDue(a, b)))() || (a.created_at || '').localeCompare(b.created_at || '');
}

const ctag = c => { const [bg, fg] = catColor(c); return c ? `<span class="ctag" style="background:${bg};color:${fg}">${esc(c)}</span>` : ''; };
const ptag = p => `<span class="wprio" style="color:${PRIO_FG[p || 'medium']}"><i style="background:${PRIO_FG[p || 'medium']}"></i>${PRIO[p || 'medium']}</span>`;
const dtag = ([label, [bg, fg]]) => `<span class="dtag" style="background:${bg};color:${fg}">${esc(label)}</span>`;

function card(w, today) {
  const s = statusOf(w);
  const p = person(w.person_id);
  const [label, bg, fg] = STATUS[s];
  return `<article class="wcard${s === 'done' ? ' is-done' : ''}">
    <button type="button" class="wc-main" data-act="openWork" data-id="${w.id}">
      <span class="wc-tags">${ctag(w.category)}${ptag(w.priority)}</span>
      <span class="wc-title">${esc(w.title)}</span>
      <span class="wc-meta">${avatar(p, 'sm')}<span class="wc-who">${esc(p ? p.name : 'Not assigned')}</span>${dtag(dueTag(w, today))}</span>
    </button>
    <button type="button" class="stbtn" data-act="cycle" data-id="${w.id}" style="background:${bg};color:${fg}" aria-label="Status ${label}. Tap to change">${label}</button>
  </article>`;
}

function tableRow(w, today) {
  const s = statusOf(w);
  const p = person(w.person_id);
  const [, bg, fg] = STATUS[s];
  return `<tr class="${s === 'done' ? 'is-done' : ''}">
    <td><button type="button" class="wt-work" data-act="openWork" data-id="${w.id}"><b>${esc(w.title)}</b>${ctag(w.category)}</button></td>
    <td><span class="wt-who">${avatar(p, 'sm')}<span>${esc(p ? p.name : '—')}</span></span></td>
    <td class="wt-d">${esc(dm(w.start_date) || '—')}</td>
    <td class="wt-d"><span class="wt-due">${esc(dm(w.due_date) || '—')}${dtag(dueTag(w, today))}</span></td>
    <td>${ptag(w.priority)}</td>
    <td><label><span class="vh">Status of ${esc(w.title)}</span><select class="st-sel" data-st="${w.id}" style="background-color:${bg};color:${fg}">${Object.entries(STATUS).map(([k, v]) => `<option value="${k}" ${k === s ? 'selected' : ''}>${v[0]}</option>`).join('')}</select></label></td>
    <td><button type="button" class="chk${s === 'done' ? ' on' : ''}" data-act="doneWork" data-id="${w.id}" aria-label="${s === 'done' ? 'Mark not done' : 'Mark done'}: ${esc(w.title)}"><span>${icon('check')}</span></button></td>
  </tr>`;
}

export function render(ctx) {
  const today = ctx.today;
  const all = store.list('work');
  const people = listPeople();
  if (st.person !== 'all' && !store.get(st.person)) st.person = 'all';
  const open = all.filter(w => statusOf(w) !== 'done');
  const late = all.filter(w => isLate(w, today));
  const weekEnd = addDays(startOfWeek(today), 6);
  const counts = {
    open: open.length, overdue: late.length,
    week: open.filter(w => w.due_date && w.due_date <= weekEnd).length,
    done: all.length - open.length, all: all.length
  };
  const shown = filtered(all, today).sort(sorter());
  const isFiltered = st.q || st.person !== 'all' || st.cat !== 'all' || st.prio !== 'all' || st.status !== 'all';

  // people who have work, plus your team, as chips
  const team = people.filter(p => p.group === 'team' || all.some(w => w.person_id === p.id)).sort(byName);
  const pChip = (id, label, av, n) => `<button type="button" class="chip pchip" data-act="person" data-v="${id}" aria-pressed="${st.person === id}">${av}${esc(label)} <span class="n">${n}</span></button>`;
  const personRow = `<div class="row-scroll" role="group" aria-label="Team">
      ${pChip('all', 'Everyone', '<span class="pav sm all" aria-hidden="true">ALL</span>', open.length)}
      ${team.map(p => pChip(p.id, p.name, avatar(p, 'sm'), open.filter(w => w.person_id === p.id).length)).join('')}
      <button type="button" class="chip dashed" data-act="addPerson">${icon('plus')}Person</button>
      ${st.person !== 'all' ? `<button type="button" class="btn ghost sm" data-act="editPerson">${icon('pencil')}Edit ${esc((person(st.person) || {}).name || '')}</button>` : ''}
    </div>`;

  const cats = [...new Set([...Object.keys(CATS), ...all.map(w => w.category).filter(Boolean)])];
  const sel = (id, label, cur, opts) => `<label><span class="vh">${label}</span><select class="chip-sel${cur !== 'all' && id !== 'wk-sort' ? ' on' : ''}" id="${id}">${opts.map(([k, l]) => `<option value="${esc(k)}" ${cur === k ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select></label>`;
  const filterRow = `<div class="row-scroll" role="group" aria-label="Filter and sort">
      ${sel('wk-cat', 'Category', st.cat, [['all', 'All categories'], ...cats.map(c => [c, c])])}
      ${sel('wk-status', 'Status', st.status, [['all', 'All statuses'], ...Object.entries(STATUS).map(([k, v]) => [k, v[0]])])}
      ${sel('wk-prio', 'Priority', st.prio, [['all', 'All priorities'], ['high', 'High'], ['medium', 'Medium'], ['low', 'Low']])}
      ${sel('wk-sort', 'Sort by', st.sort, SORTS)}
      ${isFiltered ? '<button type="button" class="btn ghost sm" data-act="clear">Clear filters</button>' : ''}
    </div>`;

  let body;
  if (!all.length) {
    body = `<div style="margin-top:18px">${empty(people.length ? 'No work allocated yet' : 'Start by adding your team', people.length ? 'Allocate work to a team member. You update the status as it moves.' : 'Add the people you give work to. They don’t need the app: you keep their status here.', `<div class="acts-c">${people.length ? '' : `<button type="button" class="btn sm" data-act="addPerson">${icon('plus')}Add a person</button>`}<button type="button" class="btn sm primary" data-act="newWork">${icon('plus')}Allocate work</button></div>`)}</div>`;
  } else if (!shown.length) {
    body = `<div style="margin-top:18px">${empty('No work matches these filters', 'Try another view or clear the filters.', '<button type="button" class="btn sm" data-act="clearAll">Clear filters</button>')}</div>`;
  } else if (ctx.wide) {
    body = `<div class="wt-wrap"><table class="wt"><thead><tr><th>Work</th><th>Assigned to</th><th>Start</th><th>Due</th><th>Priority</th><th>Status</th><th>Done</th></tr></thead><tbody>${shown.map(w => tableRow(w, today)).join('')}</tbody></table></div>`;
  } else {
    body = `<div class="wlist">${shown.map(w => card(w, today)).join('')}</div>`;
  }

  const sub = all.length ? `${plural(open.length, 'open item')}${late.length ? ` · ${late.length} overdue` : ''} · ${team.length === 1 ? '1 person' : team.length + ' people'}` : 'Work you give your team, with status and follow-ups';
  return `
  ${pageHead({ title: 'Work allocation', sub, action: `<button type="button" class="hadd" data-act="newWork" aria-label="Allocate work">${icon('plus')}<span class="hide-phone">Allocate work</span></button>` })}
  <div class="page">
    <div class="tools">
      <label class="search">${icon('search')}<span class="vh">Search work</span><input id="wk-q" type="search" value="${esc(st.q)}" placeholder="Search work, people, notes" autocomplete="off"></label>
      <div class="row-scroll" role="group" aria-label="Show">
        ${SEGS.map(([k, l]) => `<button type="button" class="chip seg${k === 'overdue' && counts.overdue ? ' red' : ''}" data-act="seg" data-v="${k}" aria-pressed="${st.seg === k}">${l} <span class="n">${counts[k]}</span></button>`).join('')}
      </div>
      ${personRow}
      ${filterRow}
    </div>
    ${all.length ? `<div class="hint" style="margin-top:12px">${ctx.wide ? 'Change a status from its list' : 'Tap a status to update it'} · due dates add a follow-up to My tasks at 10:00 AM${shown.length !== all.length ? ` · showing ${shown.length} of ${all.length}` : ''}</div>` : ''}
    ${body}
  </div>`;
}

export const actions = {
  seg(el) { st.seg = el.dataset.v; return true; },
  person(el) { st.person = el.dataset.v; return true; },
  clear() { st.q = ''; st.person = 'all'; st.cat = 'all'; st.prio = 'all'; st.status = 'all'; return true; },
  clearAll() { st.q = ''; st.person = 'all'; st.cat = 'all'; st.prio = 'all'; st.status = 'all'; st.seg = 'all'; return true; },
  newWork() { openWorkSheet(null, st.person !== 'all' ? { person_id: st.person } : {}); },
  openWork(el) { openWorkSheet(el.dataset.id); },
  addPerson() { openPersonSheet(null, { group: 'team' }); },
  editPerson() { if (st.person !== 'all') openPersonSheet(st.person); },
  cycle(el) {
    const w = store.get(el.dataset.id);
    if (!w) return;
    const next = NEXT[statusOf(w)];
    const undo = setStatus(w.id, next);
    if (next === 'done') navigator.vibrate?.(12);
    toast(`${STATUS[next][0]} · ${w.title}`, { actionLabel: 'Undo', action: undo });
  },
  doneWork(el) {
    const w = store.get(el.dataset.id);
    if (!w) return;
    const next = statusOf(w) === 'done' ? 'in_progress' : 'done';
    const undo = setStatus(w.id, next);
    toast(next === 'done' ? `Done · ${w.title}` : `Back in progress · ${w.title}`, { actionLabel: 'Undo', action: undo });
  }
};

let qTimer = null;
export function onInput(e, ctx) {
  if (e.target.id !== 'wk-q') return;
  st.q = e.target.value;
  clearTimeout(qTimer);
  qTimer = setTimeout(() => ctx.render(), 120);
}
export function onChange(e, ctx) {
  const t = e.target;
  const map = { 'wk-cat': 'cat', 'wk-status': 'status', 'wk-prio': 'prio', 'wk-sort': 'sort' };
  if (map[t.id]) { st[map[t.id]] = t.value; ctx.render(); return; }
  if (t.dataset.st) {
    const w = store.get(t.dataset.st);
    if (!w) return;
    const undo = setStatus(w.id, t.value);
    toast(`${STATUS[t.value][0]} · ${w.title}`, { actionLabel: 'Undo', action: undo });
  }
}

// ---------- allocate / edit sheet ----------
export function openWorkSheet(id, defaults = {}, draft = null) {
  const w = id ? store.get(id) : null;
  if (id && !w) return;
  const today = todayYmd();
  const v = draft || (w ? { ...w } : { title: '', person_id: defaults.person_id || '', category: '', start_date: today, due_date: defaults.due_date || addDays(today, 7), priority: 'medium', status: 'not_started', notes: '' });
  const people = listPeople();
  const cats = [...new Set([...Object.keys(CATS), ...store.list('work').map(x => x.category).filter(Boolean)])];
  const updates = (w && w.updates) || [];
  const html = `
  <form class="tf" novalidate>
    <div class="sh-top" style="margin-bottom:0"><h2>${w ? 'Work details' : 'Allocate work'}</h2><button type="button" class="ibtn" data-s="close" aria-label="Close">${icon('x')}</button></div>
    <label class="fl"><span>Work</span><textarea class="inp" name="title" id="wf-title" rows="2" placeholder="e.g. Vendor ledger reconciliation, Q3">${esc(v.title)}</textarea></label>
    <label class="fl"><span>Given to</span><select class="inp" name="person_id"><option value="">${people.length ? 'Choose a person' : 'No people yet'}</option>${personOptions(v.person_id, 'team')}<option value="__add">+ Add a person…</option></select></label>
    <div class="fl"><span id="wf-cl">Category</span>
      <div class="chips-row" role="group" aria-labelledby="wf-cl">${Object.keys(CATS).map(c => `<button type="button" class="chip" data-s="cat" data-v="${esc(c)}" aria-pressed="${v.category === c}">${esc(c)}</button>`).join('')}</div>
      <input class="inp" name="category" list="wf-cats" value="${esc(v.category || '')}" placeholder="Or type another category" autocomplete="off" aria-label="Category"><datalist id="wf-cats">${cats.map(c => `<option value="${esc(c)}"></option>`).join('')}</datalist>
    </div>
    <div class="grid2">
      <label class="fl"><span>Start date</span><input class="inp" type="date" name="start_date" value="${v.start_date || ''}"></label>
      <label class="fl"><span>Due date</span><input class="inp" type="date" name="due_date" value="${v.due_date || ''}"></label>
    </div>
    <div class="fl"><span id="wf-pl">Priority</span><div class="segc" role="radiogroup" aria-labelledby="wf-pl">${['high', 'medium', 'low'].map(k => `<label><input type="radio" name="priority" value="${k}" ${(v.priority || 'medium') === k ? 'checked' : ''}><span>${PRIO[k]}</span></label>`).join('')}</div></div>
    <div class="fl"><span id="wf-sl">Status</span><div class="segc st4" role="radiogroup" aria-labelledby="wf-sl">${Object.entries(STATUS).map(([k, s]) => `<label><input type="radio" name="status" value="${k}" ${statusOf(v) === k ? 'checked' : ''}><span>${s[0]}</span></label>`).join('')}</div></div>
    <label class="fl"><span>Notes</span><textarea class="inp" name="notes" rows="2" placeholder="Details, files to use, who to check with…">${esc(v.notes || '')}</textarea></label>
    ${w ? `<div class="fl"><span>Progress updates</span>
      <div class="upd-add"><input class="inp" id="wf-upd" placeholder="e.g. Arun says 80% done, pending 3 vendors" autocomplete="off"><button type="button" class="btn" data-s="upd">Add</button></div>
      ${updates.length ? `<ul class="upd">${updates.slice().reverse().map(u => `<li><b>${esc(fmtDate(ymd(new Date(u.at))))}</b><span>${esc(u.text)}</span></li>`).join('')}</ul>` : ''}
    </div>` : ''}
    <div class="note">${icon('bell')}<span>On the due date a follow-up appears in My tasks at 10:00 AM, with a reminder. Marking the work Done closes it.</span></div>
    <p class="ferr" data-s="err" role="alert" hidden></p>
    <div class="sh-acts">
      ${w ? `<button type="button" class="btn danger" data-s="delete">${icon('trash')}Delete</button>` : ''}
      <span class="sp"></span>
      <button type="button" class="btn" data-s="close">Cancel</button>
      <button type="submit" class="btn primary">${w ? 'Save' : 'Allocate'}</button>
    </div>
  </form>`;

  openSheet(html, {
    label: w ? 'Work details' : 'Allocate work',
    focus: w ? null : '#wf-title',
    onMount(el) {
      const form = el.querySelector('form');
      const f = form.elements;
      const err = el.querySelector('[data-s="err"]');
      const read = () => ({
        title: f.title.value.trim(), person_id: f.person_id.value === '__add' ? '' : f.person_id.value,
        category: f.category.value.trim(), start_date: f.start_date.value || null, due_date: f.due_date.value || null,
        priority: (form.querySelector('[name="priority"]:checked') || {}).value || 'medium',
        status: (form.querySelector('[name="status"]:checked') || {}).value || 'not_started',
        notes: f.notes.value.trim()
      });
      const markCats = () => el.querySelectorAll('[data-s="cat"]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.v === f.category.value.trim())));
      el.querySelectorAll('[data-s="cat"]').forEach(b => b.addEventListener('click', () => { f.category.value = f.category.value === b.dataset.v ? '' : b.dataset.v; markCats(); }));
      f.category.addEventListener('input', markCats);
      f.title.addEventListener('keydown', e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); form.requestSubmit(); } });
      f.person_id.addEventListener('change', () => {
        if (f.person_id.value !== '__add') return;
        const d = read();
        openPersonSheet(null, {
          group: 'team',
          onSaved: p => openWorkSheet(id, defaults, { ...d, person_id: p.id, updates: v.updates }),
          onCancel: () => openWorkSheet(id, defaults, d)
        });
      });
      const upd = el.querySelector('[data-s="upd"]');
      if (upd) {
        const add = () => {
          const text = el.querySelector('#wf-upd').value.trim();
          if (!text) return;
          const cur = store.get(w.id);
          store.update(w.id, { updates: [...((cur && cur.updates) || []), { at: new Date().toISOString(), text }] });
          openWorkSheet(id, defaults, { ...read(), updates: store.get(w.id).updates });
          toast('Update added');
        };
        upd.addEventListener('click', add);
        el.querySelector('#wf-upd').addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); add(); } });
      }
      const del = el.querySelector('[data-s="delete"]');
      if (del) del.addEventListener('click', () => {
        const { undo } = undoable(w.id, () => { removeLinked(w); store.remove(w.id); });
        closeSheet();
        toast('Work deleted', { actionLabel: 'Undo', action: undo });
      });
      form.addEventListener('submit', e => {
        e.preventDefault();
        const d = read();
        const showErr = (msg, field) => { err.textContent = msg; err.hidden = false; field && field.focus(); };
        if (!d.title) return showErr('Please type what the work is.', f.title);
        if (!d.person_id) return showErr('Choose who the work is given to.', f.person_id);
        if (d.start_date && d.due_date && d.due_date < d.start_date) return showErr('The due date is before the start date.', f.due_date);
        if (w) {
          const was = statusOf(w);
          const patch = { ...d };
          if (d.status === 'done' && was !== 'done') patch.done_at = new Date().toISOString();
          if (d.status !== 'done') patch.done_at = null;
          const r = store.update(w.id, patch);
          syncFollowup(r, was === 'done' && d.status !== 'done');
          toast('Saved');
        } else {
          const r = store.create('work', { ...d, updates: [], done_at: d.status === 'done' ? new Date().toISOString() : null });
          syncFollowup(r);
          const p = person(d.person_id);
          toast(`Allocated to ${p ? p.name : 'them'}${d.due_date ? ` · due ${dm(d.due_date)}` : ''}`, { actionLabel: 'Undo', action: () => { removeLinked(r); store.remove(r.id); } });
        }
        closeSheet();
      });
    }
  });
}
