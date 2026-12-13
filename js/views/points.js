// Discussion points: things to raise with each person, grouped as
// Management, Auditors and Team. Tick a point once it is discussed.
import * as store from '../store.js';
import { esc, icon, toast, openSheet, closeSheet } from '../ui.js';
import { todayYmd, dm, dmy, fmtDate, plural } from '../dates.js';
import { pageHead, empty } from '../components.js';
import { openTaskSheet } from '../sheets.js';
import { GROUPS, avatar, listPeople, person, personOptions, openPersonSheet, firstName } from '../people.js';

const SEGS = [['management', 'Management'], ['auditors', 'Auditors'], ['team', 'Team'], ['other', 'Others'], ['all', 'All open']];
const st = { group: null, qa: '', showDone: false };

export const openPoints = () => store.list('point').filter(p => p.status !== 'discussed');
const pointsOf = id => store.list('point').filter(p => p.person_id === id);
const byWaiting = (a, b) => (a.priority === 'high' ? 0 : 1) - (b.priority === 'high' ? 0 : 1) || (a.raised_on || '').localeCompare(b.raised_on || '') || (a.created_at || '').localeCompare(b.created_at || '');
const lastMet = id => pointsOf(id).filter(p => p.discussed_on).map(p => p.discussed_on).sort().pop() || null;

function setDiscussed(id, on) {
  const snap = store.snapshot(id);
  store.update(id, on ? { status: 'discussed', discussed_on: todayYmd() } : { status: 'open', discussed_on: null });
  return () => store.restore(snap);
}

function shareText(p) {
  const open = pointsOf(p.id).filter(x => x.status !== 'discussed').sort(byWaiting);
  return `Points to discuss with ${p.name} (${dmy(todayYmd())})\n` + open.map((x, i) => `${i + 1}. ${x.text}${x.priority === 'high' ? ' (important)' : ''}`).join('\n');
}

function pointRow(x) {
  const done = x.status === 'discussed';
  return `<div class="prow${done ? ' is-done' : ''}">
    <button type="button" class="chk${x.priority === 'high' ? ' p-high' : ''}" data-act="tick" data-id="${x.id}" aria-label="${done ? 'Mark not discussed' : 'Mark discussed'}: ${esc(x.text)}"><span>${icon('check')}</span></button>
    <button type="button" class="tb" data-act="openPoint" data-id="${x.id}">
      <span class="tt">${esc(x.text)}</span>
      <span class="tm">${done ? `Discussed ${esc(dm(x.discussed_on))}${x.outcome ? ' · ' + esc(x.outcome) : ''}` : `Added ${esc(dm(x.raised_on || todayYmd()))}`}</span>
    </button>
    ${x.priority === 'high' && !done ? '<span class="tag high">Important</span>' : ''}
  </div>`;
}

function personCard(p, sel) {
  const open = pointsOf(p.id).filter(x => x.status !== 'discussed').length;
  const lm = lastMet(p.id);
  return `<a class="pcard" href="#/points/${p.id}" ${sel ? 'aria-current="true"' : ''}>${avatar(p, 'lg')}<span class="pc-tx"><b>${esc(p.name)}</b><small>${esc([p.role, lm ? `last discussed ${dm(lm)}` : ''].filter(Boolean).join(' · ') || GROUPS[p.group])}</small></span>${open ? `<span class="pc-n">${open}</span>` : `<span class="pc-n zero">0</span>`}</a>`;
}

function personPanel(p, ctx) {
  const all = pointsOf(p.id);
  const open = all.filter(x => x.status !== 'discussed').sort(byWaiting);
  const done = all.filter(x => x.status === 'discussed').sort((a, b) => (b.discussed_on || '').localeCompare(a.discussed_on || '') || (b.updated_at || '').localeCompare(a.updated_at || ''));
  const shownDone = st.showDone ? done.slice(0, 100) : done.slice(0, 5);
  return `<section class="pp" aria-label="Points for ${esc(p.name)}">
    <div class="pp-head">
      ${ctx.wide ? '' : `<a class="ibtn" href="#/points" aria-label="Back to people">${icon('left')}</a>`}
      ${avatar(p, 'lg')}
      <div class="pp-who"><b>${esc(p.name)}</b><small>${esc([p.role, GROUPS[p.group]].filter(Boolean).join(' · '))}</small></div>
      <button type="button" class="ibtn" data-act="share" data-id="${p.id}" aria-label="Share the list" title="Share or copy the list" ${open.length ? '' : 'disabled'}>${icon('share')}</button>
      <button type="button" class="ibtn" data-act="editPerson" data-id="${p.id}" aria-label="Edit ${esc(p.name)}" title="Edit">${icon('pencil')}</button>
    </div>
    <form class="qa pq" data-form="pq" data-pid="${p.id}" autocomplete="off">
      <label for="pq-in" class="vh">Add a point for ${esc(p.name)}</label>
      <input id="pq-in" name="pq" value="${esc(st.qa)}" placeholder="Add a point for ${esc(firstName(p.name))}…" enterkeyhint="done" autocomplete="off">
      <button class="qa-go" type="submit" aria-label="Add point">${icon('plus')}</button>
    </form>
    <div class="hint" style="margin-top:8px">Start with <b>!</b> to mark it important · tick a point once discussed</div>
    <div class="sh" style="margin-top:18px"><h2>To discuss</h2><span class="aside">${open.length ? plural(open.length, 'point') : ''}</span></div>
    ${open.length ? `<div class="list">${open.map(pointRow).join('')}</div>` : `<div style="margin-top:12px">${empty(`Nothing to discuss with ${esc(firstName(p.name))}`, 'Add points as they come up, so nothing is forgotten in the next meeting.')}</div>`}
    ${done.length ? `<div class="sh" style="margin-top:24px"><h2>Discussed</h2><span class="aside">${done.length}</span></div>
      <div class="list">${shownDone.map(pointRow).join('')}</div>
      ${done.length > 5 ? `<button type="button" class="btn ghost sm" data-act="moreDone" style="margin-top:8px">${st.showDone ? 'Show fewer' : `Show all ${done.length}`}</button>` : ''}` : ''}
  </section>`;
}

export function render(ctx) {
  const people = listPeople();
  const allOpen = openPoints();
  const openBy = g => allOpen.filter(x => { const p = person(x.person_id); return p && p.group === g; }).length;
  if (!st.group) st.group = ['management', 'auditors', 'team', 'other'].find(g => openBy(g)) || 'management';
  const pid = ctx.params && ctx.params[0];
  let sel = pid ? person(pid) : null;
  if (sel && st.group !== 'all' && sel.group !== st.group) st.group = sel.group;
  // on the laptop, show someone straight away: the first person in the group with open points
  if (!sel && ctx.wide && st.group !== 'all') {
    const g = people.filter(p => p.group === st.group);
    sel = g.find(p => allOpen.some(x => x.person_id === p.id)) || g[0] || null;
  }
  st.shown = sel ? sel.id : null;
  if (st.lastPerson !== st.shown) { st.lastPerson = st.shown; st.showDone = false; st.qa = ''; }

  const segs = `<div class="row-scroll" role="group" aria-label="Group">${SEGS.map(([k, l]) => `<button type="button" class="chip seg" data-act="group" data-v="${k}" aria-pressed="${st.group === k}">${l} <span class="n">${k === 'all' ? allOpen.length : openBy(k)}</span></button>`).join('')}</div>`;

  let left;
  if (st.group === 'all') {
    const groups = new Map();
    for (const x of allOpen.slice().sort(byWaiting)) { if (!groups.has(x.person_id)) groups.set(x.person_id, []); groups.get(x.person_id).push(x); }
    left = groups.size ? [...groups.entries()].map(([id, xs]) => { const p = person(id); return `<section class="grp"><a class="grp-h lnk" href="#/points/${id}">${p ? avatar(p, 'sm') : ''}${esc(p ? p.name : 'Removed person')} <span class="n">${xs.length}</span>${icon('right')}</a><div class="list">${xs.map(pointRow).join('')}</div></section>`; }).join('')
      : `<div style="margin-top:16px">${empty('No open points', 'Everything has been discussed.')}</div>`;
  } else {
    const inGroup = people.filter(p => p.group === st.group);
    left = inGroup.length
      ? `<div class="plist">${inGroup.map(p => personCard(p, sel && sel.id === p.id)).join('')}</div><button type="button" class="btn ghost sm" data-act="addPerson" style="margin-top:10px">${icon('plus')}Add a person to ${GROUPS[st.group]}</button>`
      : `<div style="margin-top:14px">${empty(`No one in ${GROUPS[st.group]} yet`, st.group === 'auditors' ? 'Add your statutory, internal or GST auditors.' : st.group === 'management' ? 'Add the MD, directors or anyone you report to.' : 'Add the people you meet with.', `<button type="button" class="btn sm primary" data-act="addPerson">${icon('plus')}Add a person</button>`)}</div>`;
  }

  const sub = `${plural(allOpen.length, 'open point')}${people.length ? ` · ${people.length === 1 ? '1 person' : people.length + ' people'}` : ''}`;
  const head = pageHead({ title: 'Discussion points', sub, action: `<button type="button" class="hadd" data-act="newPoint" aria-label="New point">${icon('plus')}<span class="hide-phone">New point</span></button>` });

  if (!ctx.wide) {
    if (sel) return `${head}<div class="page narrow">${personPanel(sel, ctx)}</div>`;
    return `${head}<div class="page narrow"><div class="tools">${segs}</div>${left}</div>`;
  }
  const right = sel ? personPanel(sel, ctx) : '';
  return `${head}<div class="page"><div class="tools">${segs}</div>
    <div class="pts-cols${st.group === 'all' ? ' one' : ''}"><div class="pts-left">${left}</div>${st.group === 'all' ? '' : `<div class="pts-right">${right}</div>`}</div></div>`;
}

export const actions = {
  group(el) {
    st.group = el.dataset.v;
    if (location.hash.split('/').length > 2) { location.hash = '#/points'; return false; }
    return true;
  },
  addPerson() {
    openPersonSheet(null, {
      group: st.group === 'all' ? 'management' : st.group,
      // close first; once the sheet's history step is undone, open the new person's page
      onSaved: p => { window.addEventListener('popstate', () => { location.hash = `#/points/${p.id}`; }, { once: true }); closeSheet(); }
    });
  },
  editPerson(el) { openPersonSheet(el.dataset.id); },
  newPoint() { openPointSheet(null, { person_id: st.shown || '' }); },
  openPoint(el) { openPointSheet(el.dataset.id); },
  moreDone() { st.showDone = !st.showDone; return true; },
  tick(el) {
    const x = store.get(el.dataset.id);
    if (!x) return;
    const on = x.status !== 'discussed';
    const undo = setDiscussed(x.id, on);
    if (on) { navigator.vibrate?.(12); toast('Marked as discussed', { actions: [{ label: 'Add outcome', fn: () => openPointSheet(x.id, {}, true) }, { label: 'Undo', fn: undo }], duration: 7000 }); }
    else toast('Back on the list', { actionLabel: 'Undo', action: undo });
  },
  async share(el) {
    const p = person(el.dataset.id);
    if (!p) return;
    const text = shareText(p);
    if (navigator.share) { try { await navigator.share({ text }); return; } catch (e) { if (e && e.name === 'AbortError') return; } }
    try { await navigator.clipboard.writeText(text); toast('List copied. Paste it in WhatsApp or email.'); }
    catch { toast('Could not copy the list'); }
  }
};

export function onInput(e) { if (e.target.id === 'pq-in') st.qa = e.target.value; }

export function onSubmit(e) {
  if (e.target.dataset.form !== 'pq') return;
  const pid = e.target.dataset.pid;
  let text = st.qa.trim();
  if (!pid || !text) { document.getElementById('pq-in')?.focus(); return; }
  let priority = null;
  if (/^!+\s*/.test(text)) { priority = 'high'; text = text.replace(/^!+\s*/, ''); }
  if (/\s!(high|imp|important)?$/i.test(text)) { priority = 'high'; text = text.replace(/\s!(high|imp|important)?$/i, ''); }
  if (!text) return;
  st.qa = '';
  const r = store.create('point', { person_id: pid, text, priority, status: 'open', raised_on: todayYmd(), discussed_on: null, outcome: '' });
  toast('Point added', { actionLabel: 'Undo', action: () => store.remove(r.id) });
}

// ---------- point sheet ----------
export function openPointSheet(id, defaults = {}, focusOutcome = false, draft = null) {
  const x = id ? store.get(id) : null;
  if (id && !x) return;
  const today = todayYmd();
  const base = { text: '', person_id: defaults.person_id || '', priority: null, status: 'open', raised_on: today, discussed_on: null, outcome: '' };
  const v = draft ? { ...(x || base), ...draft } : (x ? { ...x } : base);
  const p0 = person(v.person_id);
  const html = `
  <form class="tf" novalidate>
    <div class="sh-top" style="margin-bottom:0"><h2>${x ? 'Discussion point' : 'New point'}</h2><button type="button" class="ibtn" data-s="close" aria-label="Close">${icon('x')}</button></div>
    <label class="fl"><span>Point</span><textarea class="inp" name="text" id="ptf-text" rows="3" placeholder="What do you want to raise?">${esc(v.text)}</textarea></label>
    <label class="fl"><span>With</span><select class="inp" name="person_id"><option value="">Choose a person</option>${personOptions(v.person_id, p0 ? p0.group : 'management')}<option value="__add">+ Add a person…</option></select></label>
    <div class="grid2">
      <div class="fl"><span id="ptf-pl">Importance</span><div class="segc" role="radiogroup" aria-labelledby="ptf-pl"><label><input type="radio" name="priority" value="" ${v.priority !== 'high' ? 'checked' : ''}><span>Normal</span></label><label><input type="radio" name="priority" value="high" ${v.priority === 'high' ? 'checked' : ''}><span>Important</span></label></div></div>
      <div class="fl"><span id="ptf-sl">Status</span><div class="segc" role="radiogroup" aria-labelledby="ptf-sl"><label><input type="radio" name="status" value="open" ${v.status !== 'discussed' ? 'checked' : ''}><span>Open</span></label><label><input type="radio" name="status" value="discussed" ${v.status === 'discussed' ? 'checked' : ''}><span>Discussed</span></label></div></div>
    </div>
    <div class="grid2">
      <label class="fl"><span>Added on</span><input class="inp" type="date" name="raised_on" value="${v.raised_on || today}"></label>
      <label class="fl" data-s="dwrap" ${v.status === 'discussed' ? '' : 'hidden'}><span>Discussed on</span><input class="inp" type="date" name="discussed_on" value="${v.discussed_on || today}"></label>
    </div>
    <label class="fl" data-s="owrap" ${v.status === 'discussed' ? '' : 'hidden'}><span>Outcome</span><textarea class="inp" name="outcome" id="ptf-out" rows="2" placeholder="What was decided?">${esc(v.outcome || '')}</textarea></label>
    <p class="ferr" data-s="err" role="alert" hidden></p>
    <div class="sh-acts">
      ${x ? `<button type="button" class="btn danger" data-s="delete">${icon('trash')}Delete</button><button type="button" class="btn" data-s="task">${icon('tasks')}Make a task</button>` : ''}
      <span class="sp"></span>
      <button type="button" class="btn" data-s="close">Cancel</button>
      <button type="submit" class="btn primary">${x ? 'Save' : 'Add point'}</button>
    </div>
  </form>`;
  openSheet(html, {
    label: x ? 'Discussion point' : 'New point',
    focus: focusOutcome ? '#ptf-out' : (x ? null : '#ptf-text'),
    onMount(el) {
      const form = el.querySelector('form');
      const f = form.elements;
      const err = el.querySelector('[data-s="err"]');
      const read = () => ({
        text: f.text.value.trim(), person_id: f.person_id.value === '__add' ? '' : f.person_id.value,
        priority: (form.querySelector('[name="priority"]:checked') || {}).value || null,
        status: (form.querySelector('[name="status"]:checked') || {}).value || 'open',
        raised_on: f.raised_on.value || today, discussed_on: f.discussed_on.value || today, outcome: f.outcome.value.trim()
      });
      form.querySelectorAll('[name="status"]').forEach(r => r.addEventListener('change', () => {
        const on = (form.querySelector('[name="status"]:checked') || {}).value === 'discussed';
        el.querySelector('[data-s="dwrap"]').hidden = !on;
        el.querySelector('[data-s="owrap"]').hidden = !on;
      }));
      f.person_id.addEventListener('change', () => {
        if (f.person_id.value !== '__add') return;
        const d = read();
        const back = extra => { openPointSheet(id, defaults, false, { ...d, ...extra }); };
        openPersonSheet(null, { group: 'management', onSaved: p => back({ person_id: p.id }), onCancel: () => back({}) });
      });
      f.text.addEventListener('keydown', e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); form.requestSubmit(); } });
      const del = el.querySelector('[data-s="delete"]');
      if (del) del.addEventListener('click', () => {
        const snap = store.snapshot(x.id);
        store.remove(x.id);
        closeSheet();
        toast('Point deleted', { actionLabel: 'Undo', action: () => store.restore(snap) });
      });
      const mk = el.querySelector('[data-s="task"]');
      if (mk) mk.addEventListener('click', () => openTaskSheet(null, { title: read().text || x.text, due_date: today }));
      form.addEventListener('submit', e => {
        e.preventDefault();
        const d = read();
        if (!d.text) { err.textContent = 'Please type the point.'; err.hidden = false; f.text.focus(); return; }
        if (!d.person_id) { err.textContent = 'Choose who to discuss it with.'; err.hidden = false; f.person_id.focus(); return; }
        const fields = { ...d, discussed_on: d.status === 'discussed' ? d.discussed_on : null, outcome: d.status === 'discussed' ? d.outcome : (x ? x.outcome || '' : '') };
        if (x) { store.update(x.id, fields); toast('Saved'); }
        else {
          const r = store.create('point', fields);
          const p = person(r.person_id);
          toast(`Point added for ${p ? p.name : 'them'}`, { actionLabel: 'Undo', action: () => store.remove(r.id) });
        }
        closeSheet();
      });
    }
  });
}
