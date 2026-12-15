// Categories, shared by To do and Team work, and your profile. Both live in one synced
// record each, edited in Settings.
import * as store from './store.js';
import { esc, icon } from './ui.js';
import { CONFIG } from './config.js';

// ---------- profile ----------
const PROFILE_ID = '5d1e0c1a-0003-4a5a-9a00-9e0f11e00001';
export function me() {
  const r = store.get(PROFILE_ID) || {};
  return { name: r.name || CONFIG.userName, title: r.title || CONFIG.userTitle, company: r.company || 'Star Pipes and Fittings' };
}
export function saveMe(fields) {
  if (store.get(PROFILE_ID)) store.update(PROFILE_ID, fields); else store.create('profile', fields, { id: PROFILE_ID });
}

// ---------- categories ----------
const CAT_ID = '5d1e0c1a-0003-4a5a-9a00-ca7e90000001';
export const COLORS = ['blu', 'pur', 'teal', 'amb', 'rose', 'grn', 'or', 'red', 'slate'];
const DEFAULTS = [['Finance', 'blu'], ['Accounting', 'pur'], ['Banking', 'rose'], ['GST and tax', 'teal'], ['Audit', 'amb'], ['Odoo', 'grn'], ['MIS', 'slate'], ['Personal', 'or']];
export const colorPair = c => (COLORS.includes(c) ? [`var(--${c}-s)`, `var(--${c})`] : ['var(--slate-s)', 'var(--slate)']);

export function listCats() {
  const r = store.get(CAT_ID);
  return r && Array.isArray(r.items) ? r.items.filter(c => c && c.name) : DEFAULTS.map(([name, color]) => ({ name, color }));
}
export function saveCats(items) {
  if (store.get(CAT_ID)) store.update(CAT_ID, { items }); else store.create('catlist', { items }, { id: CAT_ID });
}
const same = (a, b) => String(a || '').trim().toLowerCase() === String(b || '').trim().toLowerCase();
export const findCat = name => listCats().find(c => same(c.name, name));
export const catColor = name => { const c = findCat(name); return colorPair(c ? c.color : 'slate'); };

// Adds a category if it is new; returns its name as stored.
export function addCat(name, color = null) {
  const n = String(name || '').trim();
  if (!n) return '';
  const hit = findCat(n);
  if (hit) return hit.name;
  const items = listCats();
  items.push({ name: n, color: color || COLORS[items.length % COLORS.length] });
  saveCats(items);
  return n;
}
// Renames everywhere it is used, so tasks and work keep their category.
export function renameCat(oldName, name, color) {
  const items = listCats().map(c => (same(c.name, oldName) ? { name: name.trim(), color: color || c.color } : c));
  saveCats(items);
  if (!same(oldName, name)) {
    for (const k of ['task', 'work']) store.list(k).filter(x => same(x.category, oldName)).forEach(x => store.update(x.id, { category: name.trim() }));
  }
}
export function removeCat(name) { saveCats(listCats().filter(c => !same(c.name, name))); }
export function usage(name) {
  return { tasks: store.list('task').filter(t => !t.done && same(t.category, name)).length, work: store.list('work').filter(w => w.status !== 'done' && same(w.category, name)).length };
}
// Names for a filter: the list, then any others still in use.
export function filterCats(kinds) {
  const names = listCats().map(c => c.name);
  for (const k of kinds) for (const x of store.list(k)) if (x.category && !names.some(n => same(n, x.category))) names.push(x.category);
  return names;
}
export const catOptions = (names, allLabel = 'All categories') => [{ value: 'all', label: allLabel }, ...names.map(n => ({ value: n, label: n, dot: catColor(n)[1] }))];

// Chips with colour dots, plus "New" which opens a small box to add one.
export function catChipsHTML(selected, labelId) {
  const list = listCats();
  const extra = selected && !findCat(selected) ? [{ name: selected, color: 'slate' }] : [];
  return `<div class="chips-row cat-chips" role="group" aria-labelledby="${labelId}">${[...list, ...extra].map(c => `<button type="button" class="chip cchip" data-s="cat" data-v="${esc(c.name)}" aria-pressed="${same(c.name, selected)}"><i style="background:${colorPair(c.color)[1]}"></i>${esc(c.name)}</button>`).join('')}<button type="button" class="chip dashed" data-s="catnew">${icon('plus')}New</button></div>
    <div class="cat-new" data-s="catbox" hidden><input class="inp" data-s="catname" placeholder="New category" autocomplete="off" aria-label="New category"><button type="button" class="btn" data-s="catadd">Add</button></div>
    <input type="hidden" name="category" value="${esc(selected || '')}">`;
}
export function mountCatChips(el) {
  const hidden = el.querySelector('input[name="category"]');
  const box = el.querySelector('[data-s="catbox"]');
  const nameIn = el.querySelector('[data-s="catname"]');
  const mark = () => el.querySelectorAll('[data-s="cat"]').forEach(b => b.setAttribute('aria-pressed', String(same(b.dataset.v, hidden.value))));
  el.querySelectorAll('[data-s="cat"]').forEach(b => b.addEventListener('click', () => { hidden.value = same(hidden.value, b.dataset.v) ? '' : b.dataset.v; mark(); }));
  el.querySelector('[data-s="catnew"]').addEventListener('click', () => { box.hidden = !box.hidden; if (!box.hidden) nameIn.focus(); });
  const add = () => {
    const n = addCat(nameIn.value);
    if (!n) return;
    const row = el.querySelector('.cat-chips');
    if (!row.querySelector(`[data-s="cat"][data-v="${CSS.escape(n)}"]`)) {
      const b = document.createElement('button');
      b.type = 'button'; b.className = 'chip cchip'; b.dataset.s = 'cat'; b.dataset.v = n;
      b.innerHTML = `<i style="background:${catColor(n)[1]}"></i>${esc(n)}`;
      b.addEventListener('click', () => { hidden.value = same(hidden.value, n) ? '' : n; mark(); });
      row.insertBefore(b, row.querySelector('[data-s="catnew"]'));
    }
    hidden.value = n; mark();
    nameIn.value = ''; box.hidden = true;
  };
  el.querySelector('[data-s="catadd"]').addEventListener('click', add);
  nameIn.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); add(); } });
}
