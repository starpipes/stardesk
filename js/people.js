// People: your team (work allocation), management and auditors (discussion points).
// Record: { kind:'person', name, group, role, color }
import * as store from './store.js';
import { esc, icon, toast, openSheet, closeSheet } from './ui.js';

export const GROUPS = { team: 'Team', management: 'Management', auditors: 'Auditors', other: 'Others' };
export const GROUP_ORDER = ['management', 'auditors', 'team', 'other'];
// [background, text] pairs, picked in turn for new people
export const PALETTE = [
  ['var(--teal-s)', 'var(--teal)'], ['var(--pur-s)', 'var(--pur)'], ['var(--amb-s)', 'var(--amb)'], ['var(--rose-s)', 'var(--rose)'],
  ['var(--blu-s)', 'var(--blu)'], ['var(--grn-s)', 'var(--grn)'], ['var(--red-s)', 'var(--red)'], ['var(--slate-s)', 'var(--slate)']
];

const plainName = name => String(name || '').replace(/^(mr|mrs|ms|dr|ca|cma|shri|smt)\.?\s+/i, '').trim();
// "Mr. Thomas Mathew" → "Thomas"
export const firstName = name => plainName(name).split(/\s+/)[0] || String(name || '');

export function initials(name) {
  const w = plainName(name).split(/\s+/).filter(Boolean);
  if (!w.length) return '?';
  if (w.length === 1) return w[0].slice(0, 2).toUpperCase();
  return (w[0][0] + w[w.length - 1][0]).toUpperCase();
}
export const colorOf = p => PALETTE[(p && Number.isInteger(p.color) ? p.color : 7) % PALETTE.length];
export function avatar(p, cls = '') {
  const [bg, fg] = colorOf(p);
  return `<span class="pav ${cls}" style="background:${bg};color:${fg}" aria-hidden="true">${esc(p ? initials(p.name) : '?')}</span>`;
}
export const byName = (a, b) => (a.name || '').localeCompare(b.name || '', undefined, { sensitivity: 'base' });
export const listPeople = group => store.list('person').filter(p => !group || p.group === group).sort(byName);
export const person = id => (id ? store.get(id) : null);
export const personName = id => (person(id) || {}).name || 'Someone';

// Searching people: names that start with what was typed come first, then a later word of
// the name, then the role or group, then a match anywhere. -1: no match.
const words = s => String(s || '').toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);
export function nameRank(p, q) {
  const name = String(p.name || '').toLowerCase();
  if (name.startsWith(q) || plainName(p.name).toLowerCase().startsWith(q)) return 0;
  if (words(name).some(w => w.startsWith(q))) return 1;
  if (words(`${p.role || ''} ${GROUPS[p.group] || ''}`).some(w => w.startsWith(q))) return 2;
  if (`${name} ${p.role || ''} ${p.email || ''}`.toLowerCase().includes(q)) return 3;
  return -1;
}
// The matches in titled sections: [[title, people], ...], empty sections left out.
export function searchPeople(list, raw) {
  const q = String(raw || '').trim().toLowerCase();
  const r = [[], [], [], []];
  for (const p of list) { const k = nameRank(p, q); if (k >= 0) r[k].push(p); }
  return [[`Name starts with “${String(raw).trim()}”`, [...r[0], ...r[1]]], ['Role or group', r[2]], ['Inside the name', r[3]]].filter(s => s[1].length);
}

// Choices for a person picker, grouped, the given group first. sub(p) can add a line under each name.
export function personPickOptions(firstGroup = 'team', sub = null) {
  const all = listPeople();
  const order = [firstGroup, ...GROUP_ORDER.filter(g => g !== firstGroup)];
  const out = [];
  for (const g of order) for (const p of all.filter(x => (x.group || 'other') === g)) out.push({ value: p.id, label: p.name, sub: sub ? sub(p) : (p.role || ''), avatar: avatar(p, 'sm'), group: GROUPS[g], t: p.role || '' });
  return out;
}

// Everyone in one list (from Settings), grouped, with add and edit.
export function openPeopleManager() {
  const all = listPeople();
  const back = () => openPeopleManager();
  const html = `
  <div class="sh-top"><div><h2>People</h2><div class="sub">${all.length ? `${all.length === 1 ? '1 person' : all.length + ' people'} · used in Team work and Points` : 'No one added yet'}</div></div><button type="button" class="ibtn" data-s="close" aria-label="Close">${icon('x')}</button></div>
  ${GROUP_ORDER.map(g => { const ps = all.filter(p => p.group === g); return ps.length ? `<div class="grp-h" style="margin:14px 2px 8px">${GROUPS[g]} <span class="n">${ps.length}</span></div><div class="plist" style="margin-top:0">${ps.map(p => `<button type="button" class="pcard" data-s="edit" data-id="${p.id}">${avatar(p, 'lg')}<span class="pc-tx"><b>${esc(p.name)}</b><small>${esc(p.role || GROUPS[p.group])}</small></span>${icon('pencil')}</button>`).join('')}</div>` : ''; }).join('')}
  <div class="sh-acts" style="margin-top:16px"><span class="sp"></span><button type="button" class="btn" data-s="close">Close</button><button type="button" class="btn primary" data-s="add">${icon('plus')}Add a person</button></div>`;
  openSheet(html, {
    label: 'People',
    onMount(el) {
      el.querySelectorAll('[data-s="edit"]').forEach(b => b.addEventListener('click', () => openPersonSheet(b.dataset.id, { onSaved: back, onCancel: back })));
      el.querySelector('[data-s="add"]').addEventListener('click', () => openPersonSheet(null, { group: 'team', onSaved: back, onCancel: back }));
    }
  });
}

// onSaved / onCancel let another sheet open this one and then take over again.
export function openPersonSheet(id, { group = 'team', onSaved = null, onCancel = null, usage = '', focus = null } = {}) {
  const p = id ? store.get(id) : null;
  const v = p ? { ...p } : { name: '', role: '', group, email: '' };
  const html = `
  <form class="tf" novalidate>
    <div class="sh-top" style="margin-bottom:0"><h2>${p ? 'Edit person' : 'Add a person'}</h2><button type="button" class="ibtn" data-s="close" aria-label="Close">${icon('x')}</button></div>
    <label class="fl"><span>Name</span><input class="inp" name="name" id="pf-name" value="${esc(v.name)}" placeholder="e.g. Arun Kumar" autocomplete="off"></label>
    <label class="fl"><span>Role or designation</span><input class="inp" name="role" value="${esc(v.role || '')}" placeholder="e.g. Accountant, MD, Statutory auditor" autocomplete="off"></label>
    <div class="fl"><span id="pf-gl">Group</span><div class="segc" role="radiogroup" aria-labelledby="pf-gl">${['team', 'management', 'auditors', 'other'].map(k => `<label><input type="radio" name="group" value="${k}" ${v.group === k ? 'checked' : ''}><span>${GROUPS[k]}</span></label>`).join('')}</div></div>
    <label class="fl"><span>Email, for Meet invites</span><input class="inp" type="email" name="email" id="pf-email" value="${esc(v.email || '')}" placeholder="Optional, e.g. arun@starpipe.in" autocomplete="off" inputmode="email"><small class="hint" style="margin:0">Points adds this person to the Google Calendar invite when you schedule a Meet.</small></label>
    ${usage ? `<div class="note">${icon('info')}<span>${esc(usage)}</span></div>` : ''}
    <p class="ferr" data-s="err" role="alert" hidden></p>
    <div class="sh-acts">
      ${p ? `<button type="button" class="btn danger" data-s="delete">${icon('trash')}Remove</button>` : ''}
      <span class="sp"></span>
      <button type="button" class="btn" data-s="${onCancel ? 'back' : 'close'}">${onCancel ? 'Back' : 'Cancel'}</button>
      <button type="submit" class="btn primary">${p ? 'Save' : 'Add person'}</button>
    </div>
  </form>`;
  openSheet(html, {
    label: p ? 'Edit person' : 'Add a person',
    focus: focus === 'email' ? '#pf-email' : p ? null : '#pf-name',
    onMount(el) {
      const form = el.querySelector('form');
      const err = el.querySelector('[data-s="err"]');
      const back = el.querySelector('[data-s="back"]');
      if (back) back.addEventListener('click', () => onCancel());
      const del = el.querySelector('[data-s="delete"]');
      if (del) del.addEventListener('click', () => {
        const snap = store.snapshot(p.id);
        store.remove(p.id);
        closeSheet();
        toast(`${p.name} removed`, { actionLabel: 'Undo', action: () => store.restore(snap) });
      });
      form.addEventListener('submit', e => {
        e.preventDefault();
        const name = form.elements.name.value.trim();
        if (!name) { err.textContent = 'Please type a name.'; err.hidden = false; form.elements.name.focus(); return; }
        const email = form.elements.email.value.trim();
        if (email && !/^\S+@\S+\.\S+$/.test(email)) { err.textContent = 'That email does not look right. Check it, or leave it empty.'; err.hidden = false; form.elements.email.focus(); return; }
        const fields = { name, role: form.elements.role.value.trim(), group: (form.querySelector('[name="group"]:checked') || {}).value || 'team', email };
        let rec;
        if (p) { rec = store.update(p.id, fields); toast('Saved'); }
        else {
          const used = store.list('person').length;
          rec = store.create('person', { ...fields, color: used % (PALETTE.length - 1) });
          toast(`${name} added`);
        }
        // handing over to another sheet: replace this one rather than closing, so history stays right
        if (onSaved) onSaved(rec); else closeSheet();
      });
    }
  });
}
