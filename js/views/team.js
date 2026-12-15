// Team work: work given to the team. You move it through To start → In progress → Waiting → Done;
// each due date puts a follow-up into To do (10:00 AM on the due date).
import * as store from '../store.js';
import { esc, icon, toast, openSheet, closeSheet } from '../ui.js';
import { todayYmd, addDays, startOfWeek, diffDays, dm, ymd, plural, fmtDate } from '../dates.js';
import { pageHead, empty } from '../components.js';
import { avatar, listPeople, person, personOptions, openPersonSheet, byName, firstName } from '../people.js';
import { syncLinked, removeLinked, undoable } from '../links.js';

export const STATUS = {
  not_started: ['To start', 'var(--slate-s)', 'var(--slate)'],
  in_progress: ['In progress', 'var(--blu-s)', 'var(--blu)'],
  waiting: ['Waiting', 'var(--amb-s)', 'var(--amb)'],
  done: ['Done', 'var(--grn-s)', 'var(--grn)']
};
const NEXT = { not_started: 'in_progress', in_progress: 'waiting', waiting: 'done', done: 'not_started' };
const COLS = [['not_started', ''], ['in_progress', 'p'], ['waiting', 'w']];
export const CATS = {
  'Odoo': ['var(--pur-s)', 'var(--pur)'], 'Accounting': ['var(--blu-s)', 'var(--blu)'], 'GST and tax': ['var(--teal-s)', 'var(--teal)'],
  'Audit': ['var(--amb-s)', 'var(--amb)'], 'Banking': ['var(--rose-s)', 'var(--rose)'], 'MIS': ['var(--slate-s)', 'var(--slate)']
};
export const catColor = c => CATS[c] || ['var(--slate-s)', 'var(--slate)'];
const TONE = { late: ['var(--red-s)', 'var(--red)'], today: ['var(--amb-s)', 'var(--amb)'], done: ['var(--grn-s)', 'var(--grn)'], plain: ['var(--slate-s)', 'var(--mu)'] };
const SEGS = [['open', 'Open'], ['week', 'This week'], ['late', 'Late'], ['done', 'Done']];

const st = { seg: 'open', person: 'all', cat: 'all', high: false, q: '', showDone: false };

const statusOf = w => (STATUS[w.status] ? w.status : 'not_started');
export const isLate = (w, today = todayYmd()) => statusOf(w) !== 'done' && !!w.due_date && w.due_date < today;
export const openWork = () => store.list('work').filter(w => statusOf(w) !== 'done');
const isHigh = w => w.priority === 'high';

function dueTag(w, today) {
  if (statusOf(w) === 'done') return [`Done${w.done_at ? ' ' + dm(ymd(new Date(w.done_at))) : ''}`, TONE.done];
  if (!w.due_date) return ['No due date', TONE.plain];
  const n = diffDays(today, w.due_date);
  if (n < 0) return [-n === 1 ? '1 day late' : `${-n} days late`, TONE.late];
  if (n === 0) return ['Due today', TONE.today];
  if (n === 1) return ['Due tomorrow', TONE.plain];
  return [`Due ${dm(w.due_date)}`, TONE.plain];
}

// ---------- follow-up task in To do ----------
export function syncFollowup(w, reopen = false) {
  if (!w.due_date) { syncLinked(w, 'followup', null); return; }
  const p = person(w.person_id);
  syncLinked(w, 'followup', {
    title: `Follow up: ${w.title}${p ? ` (${p.name})` : ''}`,
    due_date: w.due_date, due_time: '10:00', remind: 'at',
    category: 'Work allocation', priority: isHigh(w) ? 'high' : null,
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

// ---------- the board ----------
function matches(w, today, seg = st.seg) {
  const s = statusOf(w);
  const weekEnd = addDays(startOfWeek(today), 6);
  if (seg === 'open' && s === 'done') return false;
  if (seg === 'week' && (s === 'done' || !w.due_date || w.due_date > weekEnd)) return false;
  if (seg === 'late' && !isLate(w, today)) return false;
  if (seg === 'done' && s !== 'done') return false;
  if (st.person !== 'all' && w.person_id !== st.person) return false;
  if (st.cat !== 'all' && (w.category || '') !== st.cat) return false;
  if (st.high && !isHigh(w)) return false;
  const q = st.q.trim().toLowerCase();
  if (q) {
    const p = person(w.person_id);
    if (!`${w.title} ${w.notes || ''} ${w.category || ''} ${p ? p.name : ''}`.toLowerCase().includes(q)) return false;
  }
  return true;
}
const byDue = (a, b) => (a.due_date || '9999').localeCompare(b.due_date || '9999') || (isHigh(a) ? 0 : 1) - (isHigh(b) ? 0 : 1) || (a.created_at || '').localeCompare(b.created_at || '');

const ctag = c => { const [bg, fg] = catColor(c); return c ? `<span class="ctag" style="background:${bg};color:${fg}">${esc(c)}</span>` : ''; };
const dtag = ([label, [bg, fg]]) => `<span class="dtag" style="background:${bg};color:${fg}">${esc(label)}</span>`;

function card(w, today) {
  const s = statusOf(w);
  const p = person(w.person_id);
  const late = isLate(w, today);
  const dueToday = s !== 'done' && w.due_date === today;
  const next = NEXT[s];
  const btn = s === 'done'
    ? `<button type="button" class="wnext fin" data-act="doneWork" data-id="${w.id}" aria-label="Done. Move back to in progress: ${esc(w.title)}" title="Move back to in progress">${icon('check')}</button>`
    : `<button type="button" class="wnext${next === 'done' ? ' fin' : ''}" data-act="cycle" data-id="${w.id}" aria-label="Move to ${STATUS[next][0]}: ${esc(w.title)}" title="Move to ${STATUS[next][0]}">${icon(next === 'done' ? 'check' : 'arrowR')}</button>`;
  return `<article class="wcard${s === 'done' ? ' is-done' : ''}${late ? ' late' : dueToday ? ' today' : ''}">
    <button type="button" class="wc-main" data-act="openWork" data-id="${w.id}">
      <span class="wc-tags">${ctag(w.category)}${isHigh(w) && s !== 'done' ? '<span class="tag high">High</span>' : ''}</span>
      <span class="wc-title">${esc(w.title)}</span>
      <span class="wc-meta">${avatar(p, 'sm')}<span>${esc(p ? p.name : 'Not assigned')}</span>${dtag(dueTag(w, today))}</span>
    </button>
    ${btn}
  </article>`;
}

export function render(ctx) {
  const today = ctx.today;
  const all = store.list('work');
  const people = listPeople();
  if (st.person !== 'all' && !store.get(st.person)) st.person = 'all';
  const open = all.filter(w => statusOf(w) !== 'done');
  const late = all.filter(w => isLate(w, today));
  const weekStart = startOfWeek(today);
  const counts = {};
  for (const [k] of SEGS) counts[k] = all.filter(w => matches(w, today, k)).length;

  // the people rail: everyone with work, plus your team
  const team = people.filter(p => p.group === 'team' || all.some(w => w.person_id === p.id)).sort(byName);
  const note = p => {
    const ws = open.filter(w => w.person_id === p.id);
    const l = ws.filter(w => isLate(w, today)).length;
    const t = ws.filter(w => w.due_date === today).length;
    if (l) return `<small class="warn">${l} late</small>`;
    if (t) return `<small class="soon">${t} due today</small>`;
    return `<small>${esc(p.role || (ws.length ? plural(ws.length, 'open item') : 'Nothing open'))}</small>`;
  };
  const rail = `<nav class="prail" aria-label="People">
      <h2 class="sec">People</h2>
      <button type="button" class="pcard" data-act="person" data-v="all" ${st.person === 'all' ? 'aria-current="true"' : ''}><span class="pav all" aria-hidden="true">ALL</span><span class="pc-tx"><b>Everyone</b><small>${late.length ? `<span class="red">${late.length} late</span>` : plural(team.length, 'person').replace('persons', 'people')}</small></span><span class="pc-n">${open.length}</span></button>
      ${team.map(p => { const n = open.filter(w => w.person_id === p.id).length; return `<button type="button" class="pcard" data-act="person" data-v="${p.id}" ${st.person === p.id ? 'aria-current="true"' : ''}>${avatar(p)}<span class="pc-tx"><b>${esc(p.name)}</b>${note(p)}</span><span class="pc-n${n ? '' : ' zero'}">${n}</span></button>`; }).join('')}
      <button type="button" class="pcard dashed" data-act="addPerson">${icon('plus')}Add person</button>
    </nav>`;

  const cats = [...new Set([...Object.keys(CATS), ...all.map(w => w.category).filter(Boolean)])];
  const isFiltered = st.q || st.cat !== 'all' || st.high;
  const sel = st.person !== 'all' ? person(st.person) : null;
  const bar = `<div class="bar" role="group" aria-label="Show and filter">
      <div class="segs" role="group" aria-label="Show">${SEGS.map(([k, l]) => `<button type="button" class="${k === 'late' && counts.late ? 'warn' : ''}" data-act="seg" data-v="${k}" aria-pressed="${st.seg === k}">${l} <span class="n">${counts[k]}</span></button>`).join('')}</div>
      <button type="button" class="tgl" data-act="high" aria-pressed="${st.high}">${icon('flag')}High only</button>
      <label><span class="vh">Category</span><select class="chip-sel${st.cat !== 'all' ? ' on' : ''}" id="wk-cat"><option value="all">All categories</option>${cats.map(c => `<option value="${esc(c)}" ${st.cat === c ? 'selected' : ''}>${esc(c)}</option>`).join('')}</select></label>
      <label class="search">${icon('search')}<span class="vh">Search work</span><input id="wk-q" type="search" value="${esc(st.q)}" placeholder="Search work, people, notes" autocomplete="off"></label>
      ${isFiltered ? '<button type="button" class="btn ghost sm" data-act="clear">Clear</button>' : ''}
      ${sel ? `<button type="button" class="btn ghost sm" data-act="editPerson">${icon('pencil')}Edit ${esc(firstName(sel.name))}</button>` : ''}
    </div>`;

  const shown = all.filter(w => matches(w, today)).sort(byDue);
  let body;
  if (!all.length) {
    body = empty(people.length ? 'No work given yet' : 'Start by adding your team', people.length ? 'Give work to a team member. You move it along as it progresses.' : 'Add the people you give work to. They don’t need the app: you keep their status here.', `<div class="acts-c">${people.length ? '' : `<button type="button" class="btn sm" data-act="addPerson">${icon('plus')}Add a person</button>`}<button type="button" class="btn sm primary" data-act="newWork">${icon('plus')}Allocate work</button></div>`);
  } else if (st.seg === 'done') {
    body = shown.length ? `<div class="klist" style="margin-top:18px;max-width:720px">${shown.sort((a, b) => (b.done_at || '').localeCompare(a.done_at || '')).map(w => card(w, today)).join('')}</div>` : empty('Nothing done yet', 'Work you mark done shows up here.');
  } else if (!shown.length) {
    body = empty('No work matches', 'Try another view or clear the filters.', '<button type="button" class="btn sm" data-act="clearAll">Show all open work</button>');
  } else {
    const cols = COLS.map(([k, dot]) => {
      const ws = shown.filter(w => statusOf(w) === k);
      return `<section class="kcol" aria-label="${STATUS[k][0]}"><div class="kcol-h"><i class="${dot}"></i><b>${STATUS[k][0]}</b><span>${ws.length}</span></div>
        <div class="klist">${ws.length ? ws.map(w => card(w, today)).join('') : '<div class="kempty">Nothing here</div>'}</div></section>`;
    }).join('');
    const doneWeek = all.filter(w => statusOf(w) === 'done' && w.done_at && ymd(new Date(w.done_at)) >= weekStart && matches(w, today, 'done'));
    body = `<div class="kan">${cols}</div>
      ${doneWeek.length ? `<button type="button" class="more-done" data-act="showDone" aria-expanded="${st.showDone}"><span class="ok">${icon('check')}</span>Done this week · ${doneWeek.length} · ${st.showDone ? 'Hide' : 'Show'}</button>
        ${st.showDone ? `<div class="klist" style="margin-top:12px;max-width:720px">${doneWeek.map(w => card(w, today)).join('')}</div>` : ''}` : ''}`;
  }

  const subHtml = all.length
    ? `${open.length} OPEN${late.length ? ` · <span class="red">${late.length} LATE</span>` : ''} · ${team.length === 1 ? '1 PERSON' : team.length + ' PEOPLE'}<span class="hide-phone"> · DUE DATES SHOW UP IN YOUR TO DO</span>`
    : 'WORK YOU GIVE YOUR TEAM';
  return `
  ${pageHead({ title: 'Team work', subHtml, action: `<button type="button" class="hadd" data-act="newWork" aria-label="Allocate work">${icon('plus')}<span class="hide-phone">Allocate work</span></button>` })}
  <div class="page">
    <div class="tw-cols">
      ${rail}
      <div style="min-width:0">
        ${bar}
        <div style="margin-top:4px">${body}</div>
        ${all.length && st.seg !== 'done' ? `<p class="hint">Tap the arrow to move work to the next stage · on the due date a follow-up appears in To do at 10:00 AM</p>` : ''}
      </div>
    </div>
  </div>`;
}

export const actions = {
  seg(el) { st.seg = el.dataset.v; return true; },
  person(el) { st.person = el.dataset.v; return true; },
  high() { st.high = !st.high; return true; },
  showDone() { st.showDone = !st.showDone; return true; },
  clear() { st.q = ''; st.cat = 'all'; st.high = false; return true; },
  clearAll() { st.q = ''; st.person = 'all'; st.cat = 'all'; st.high = false; st.seg = 'open'; return true; },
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
  if (e.target.id === 'wk-cat') { st.cat = e.target.value; ctx.render(); }
}

// ---------- allocate / edit sheet ----------
export function openWorkSheet(id, defaults = {}, draft = null) {
  const w = id ? store.get(id) : null;
  if (id && !w) return;
  const today = todayYmd();
  const v = draft || (w ? { ...w } : { title: '', person_id: defaults.person_id || '', category: '', start_date: today, due_date: defaults.due_date || addDays(today, 7), priority: null, status: 'not_started', notes: '' });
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
    <div class="fl"><span id="wf-pl">Priority</span><div class="segc" role="radiogroup" aria-labelledby="wf-pl">${[['high', 'High'], ['', 'Normal']].map(([k, l]) => `<label><input type="radio" name="priority" value="${k}" ${(isHigh(v) ? 'high' : '') === k ? 'checked' : ''}><span>${l}</span></label>`).join('')}</div></div>
    <div class="fl"><span id="wf-sl">Status</span><div class="segc" role="radiogroup" aria-labelledby="wf-sl">${Object.entries(STATUS).map(([k, s]) => `<label><input type="radio" name="status" value="${k}" ${statusOf(v) === k ? 'checked' : ''}><span>${s[0]}</span></label>`).join('')}</div></div>
    <label class="fl"><span>Notes</span><textarea class="inp" name="notes" rows="2" placeholder="Details, files to use, who to check with…">${esc(v.notes || '')}</textarea></label>
    ${w ? `<div class="fl"><span>Progress updates</span>
      <div class="upd-add"><input class="inp" id="wf-upd" placeholder="e.g. Arun says 80% done, pending 3 vendors" autocomplete="off"><button type="button" class="btn" data-s="upd">Add</button></div>
      ${updates.length ? `<ul class="upd">${updates.slice().reverse().map(u => `<li><b>${esc(fmtDate(ymd(new Date(u.at))))}</b><span>${esc(u.text)}</span></li>`).join('')}</ul>` : ''}
    </div>` : ''}
    <div class="note">${icon('bell')}<span>On the due date a follow-up appears in To do at 10:00 AM, with a reminder. Marking the work Done closes it.</span></div>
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
        priority: (form.querySelector('[name="priority"]:checked') || {}).value || null,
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
