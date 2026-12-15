// Styled pickers in place of the browser's own drop-downs.
// A hidden input holds the value and fires a normal 'change' event, so forms and views
// read it just as they read a <select>. Inside a sheet the list opens in place; on a
// page it floats below the button (or above it when there is no room).
import { esc, icon } from './ui.js';
import { todayYmd, addDays, parseYmd, ymd, dm, startOfWeek, DOW_S, MON_L } from './dates.js';

let seq = 0;
const key = v => String(v ?? '');

// option: { value, label, short?, sub?, dot?: css colour, avatar?: html, group?: heading, t?: extra search words }
function optBody(o) {
  return `${o.avatar || ''}${o.dot ? `<i class="pk-dot" style="background:${o.dot}"></i>` : ''}<span class="pk-ot"><b>${esc(o.label)}</b>${o.sub ? `<small>${esc(o.sub)}</small>` : ''}</span>`;
}
function shown(o, placeholder, leadIcon = '') {
  if (!o) return `${leadIcon}<span class="pk-ph">${esc(placeholder)}</span>`;
  return `${leadIcon}${o.avatar || ''}${o.dot ? `<i class="pk-dot" style="background:${o.dot}"></i>` : ''}<span class="pk-bt">${esc(o.short || o.label)}</span>`;
}
function listHTML(options, value) {
  let html = '';
  let g = null;
  for (const o of options) {
    if (o.group !== undefined && o.group !== g) { g = o.group; if (g) html += `<div class="pk-g" role="presentation">${esc(g)}</div>`; }
    const sel = !o.add && key(o.value) === key(value);
    html += `<button type="button" class="pk-o${o.add ? ' add' : ''}" role="option" aria-selected="${sel}" data-v="${esc(key(o.value))}" data-l="${esc(o.short || o.label)}" data-t="${esc(`${o.label} ${o.sub || ''} ${o.t || ''}`.toLowerCase())}">${o.add ? `${icon('plus')}<span class="pk-ot"><b>${esc(o.label)}</b></span>` : optBody(o)}${icon('check', 'pk-ck')}</button>`;
  }
  return html;
}

// A single-choice picker. allowNew: the search box can also take a value that is not in the list.
export function pickerHTML({ name = '', id = '', value = '', options = [], placeholder = 'Choose', label = '', search = false, allowNew = false, cls = '', lead = '' }) {
  const pid = `pk${++seq}`;
  const cur = options.find(o => !o.add && key(o.value) === key(value)) || (allowNew && value ? { value, label: value } : null);
  return `<div class="pk ${cls}" data-pk>
    <input type="hidden" ${name ? `name="${esc(name)}"` : ''} ${id ? `id="${esc(id)}"` : ''} value="${esc(key(value))}">
    <button type="button" class="pk-btn" aria-haspopup="listbox" aria-expanded="false" aria-controls="${pid}"${label ? ` aria-label="${esc(label)}"` : ''} data-ph="${esc(placeholder)}"><span class="pk-v">${shown(cur, placeholder, lead)}</span>${icon('down', 'pk-chev')}</button>
    <div class="pk-pop" id="${pid}" hidden>
      ${search || allowNew ? `<label class="pk-q">${icon('search')}<input type="search" placeholder="${allowNew ? 'Find or type a new one' : 'Find'}" aria-label="Find" autocomplete="off" enterkeyhint="done"></label>` : ''}
      <div class="pk-list" role="listbox"${label ? ` aria-label="${esc(label)}"` : ''}>${listHTML(options, value)}${allowNew ? `<button type="button" class="pk-o pk-new" role="option" aria-selected="false" data-v="" data-l="" hidden>${icon('plus')}<span class="pk-ot"><b></b></span></button>` : ''}</div>
    </div>
  </div>`;
}

const labelFrom = o => `${o.querySelector('.pav') ? o.querySelector('.pav').outerHTML : ''}${o.querySelector('.pk-dot') ? o.querySelector('.pk-dot').outerHTML : ''}<span class="pk-bt">${esc(o.dataset.l)}</span>`;
const lead = pk => { const i = pk.querySelector('.pk-v > .ic'); return i ? i.outerHTML : ''; };

// Changes the choices (and the value) of a picker already on the page.
export function setPickerOptions(pk, options, value) {
  const list = pk.querySelector('.pk-list');
  const nw = list.querySelector('.pk-new');
  list.innerHTML = listHTML(options, value);
  if (nw) list.appendChild(nw);
  setPickerValue(pk, value, false);
}

// Sets the value without the user choosing it. fire: also send the 'change' event.
export function setPickerValue(pk, value, fire = false) {
  const v = key(value);
  const inp = pk.querySelector('input[type="hidden"]');
  inp.value = v;
  let hit = null;
  pk.querySelectorAll('.pk-o:not(.pk-new):not(.add)').forEach(o => { const s = o.dataset.v === v; o.setAttribute('aria-selected', String(s)); if (s) hit = o; });
  const btn = pk.querySelector('.pk-btn');
  if (pk.classList.contains('pk-date')) pk.querySelector('.pk-v').innerHTML = `${lead(pk)}<span class="pk-bt">${esc(dateLabel(v, btn.dataset.ph))}</span>`;
  else pk.querySelector('.pk-v').innerHTML = hit ? lead(pk) + labelFrom(hit) : v ? `${lead(pk)}<span class="pk-bt">${esc(v)}</span>` : `${lead(pk)}<span class="pk-ph">${esc(btn.dataset.ph || 'Choose')}</span>`;
  if (pk.classList.contains('pk-date')) {
    pk.querySelectorAll('.pk-day').forEach(d => d.setAttribute('aria-pressed', String(d.dataset.v === v)));
    pk.querySelectorAll('.pk-quick .pk-o').forEach(o => o.setAttribute('aria-selected', String(o.dataset.v === v)));
  }
  if (fire) inp.dispatchEvent(new Event('change', { bubbles: true }));
}

// ---------- the date popover ----------
export function dateLabel(v, none = 'No date') {
  if (!v) return none;
  const t = todayYmd();
  if (v === t) return 'Today';
  if (v === addDays(t, 1)) return 'Tomorrow';
  if (v === addDays(t, -1)) return 'Yesterday';
  const d = parseYmd(v);
  return `${DOW_S[d.getDay()]} ${dm(v)}${d.getFullYear() !== parseYmd(t).getFullYear() ? ' ' + d.getFullYear() : ''}`;
}
function monthHTML(ym, value) {
  const first = `${ym}-01`;
  const d0 = parseYmd(first);
  const t = todayYmd();
  const start = startOfWeek(first);
  const nextM = ymd(new Date(d0.getFullYear(), d0.getMonth() + 1, 1));
  let days = '';
  for (let i = 0, d = start; i < 42; i++, d = addDays(d, 1)) {
    if (i >= 35 && d >= nextM) break;
    const out = d.slice(0, 7) !== ym;
    days += `<button type="button" class="pk-day${out ? ' out' : ''}${d === t ? ' today' : ''}" data-v="${d}" aria-pressed="${d === value}" aria-label="${esc(dateLabel(d))}">${parseYmd(d).getDate()}</button>`;
  }
  return `<div class="pk-mh"><button type="button" class="pk-mnav" data-n="-1" aria-label="Previous month">${icon('left')}</button><b>${MON_L[d0.getMonth()]} ${d0.getFullYear()}</b><button type="button" class="pk-mnav" data-n="1" aria-label="Next month">${icon('right')}</button></div>
    <div class="pk-wd" aria-hidden="true"><span>M</span><span>T</span><span>W</span><span>T</span><span>F</span><span>S</span><span>S</span></div>
    <div class="pk-days">${days}</div>`;
}
// quick: [[label, ymd]] shown as chips above the month. none: what the button says with no date.
// clear: also offer a chip that clears the date.
export function datePickerHTML({ name = '', id = '', value = '', quick = null, none = 'No date', clear = true, label = 'Date', cls = '' }) {
  const t = todayYmd();
  const q = quick || [['Today', t], ['Tomorrow', addDays(t, 1)], ['Next Monday', addDays(startOfWeek(t), 7)]];
  if (!clear) none = none || 'Pick a date';
  const pid = `pk${++seq}`;
  return `<div class="pk pk-date ${cls}" data-pk data-month="${(value || t).slice(0, 7)}">
    <input type="hidden" ${name ? `name="${esc(name)}"` : ''} ${id ? `id="${esc(id)}"` : ''} value="${esc(value)}">
    <button type="button" class="pk-btn" aria-haspopup="dialog" aria-expanded="false" aria-controls="${pid}" aria-label="${esc(label)}" data-ph="${esc(none || 'Pick a date')}"><span class="pk-v">${icon('calendar')}<span class="pk-bt">${esc(dateLabel(value, none || 'Pick a date'))}</span></span>${icon('down', 'pk-chev')}</button>
    <div class="pk-pop" id="${pid}" role="dialog" aria-label="${esc(label)}" hidden>
      ${q.length || clear ? `<div class="pk-quick">${q.map(([l, d]) => `<button type="button" class="pk-o" data-v="${d}" data-l="${esc(l)}" aria-selected="${d === value}">${esc(l)}</button>`).join('')}${clear ? `<button type="button" class="pk-o" data-v="" data-l="${esc(none)}" aria-selected="${!value}">${esc(none)}</button>` : ''}</div>` : ''}
      <div class="pk-cal">${monthHTML((value || t).slice(0, 7), value)}</div>
    </div>
  </div>`;
}

// ---------- behaviour, shared by every picker ----------
function openPk(pk) {
  document.querySelectorAll('.pk.open').forEach(p => { if (p !== pk) closePk(p); });
  const pop = pk.querySelector('.pk-pop');
  pk.classList.add('open');
  pop.hidden = false;
  pk.querySelector('.pk-btn').setAttribute('aria-expanded', 'true');
  if (pk.classList.contains('pk-date')) {
    const v = pk.querySelector('input[type="hidden"]').value;
    const ym = (v || todayYmd()).slice(0, 7);
    if (pk.dataset.month !== ym) { pk.dataset.month = ym; pk.querySelector('.pk-cal').innerHTML = monthHTML(ym, v); }
  }
  const inSheet = !!pk.closest('.sheet');
  pk.classList.remove('up');
  let reveal = inSheet;
  if (!inSheet) {
    // open upwards only when the whole list fits above (clear of the top bar); otherwise
    // open below and scroll the page so the list can be seen
    const r = pk.getBoundingClientRect();
    const need = Math.min(360, pop.scrollHeight) + 16;
    const below = window.innerHeight - r.bottom;
    const above = r.top - 72;
    if (below < need && above >= need) pk.classList.add('up');
    else if (below < need) reveal = true;
  }
  const q = pop.querySelector('.pk-q input');
  if (q) { q.value = ''; filter(pk, ''); }
  const target = (q && window.matchMedia('(pointer: fine)').matches ? q : null) || pop.querySelector('[aria-selected="true"], [aria-pressed="true"]') || pop.querySelector('.pk-o, .pk-day');
  if (target) target.focus({ preventScroll: true });
  if (reveal) requestAnimationFrame(() => pop.scrollIntoView({ block: 'nearest', behavior: 'smooth' }));
}
function closePk(pk, focusBtn = false) {
  pk.classList.remove('open', 'up');
  pk.querySelector('.pk-pop').hidden = true;
  const btn = pk.querySelector('.pk-btn');
  btn.setAttribute('aria-expanded', 'false');
  if (focusBtn) btn.focus({ preventScroll: true });
}
function choose(pk, v) {
  closePk(pk, true);
  setPickerValue(pk, v, true);
}
function filter(pk, raw) {
  const q = raw.trim().toLowerCase();
  let exact = false;
  pk.querySelectorAll('.pk-list .pk-o:not(.pk-new)').forEach(o => {
    const hit = !q || o.dataset.t.includes(q) || o.classList.contains('add');
    o.hidden = !hit;
    if (q && (o.dataset.v.toLowerCase() === q || (o.dataset.l || '').toLowerCase() === q)) exact = true;
  });
  pk.querySelectorAll('.pk-g').forEach(g => {
    let n = g.nextElementSibling, vis = false;
    while (n && !n.classList.contains('pk-g')) { if (n.classList.contains('pk-o') && !n.hidden && !n.classList.contains('add')) vis = true; n = n.nextElementSibling; }
    g.hidden = !vis;
  });
  const nw = pk.querySelector('.pk-new');
  if (nw) {
    const val = raw.trim();
    nw.hidden = !val || exact;
    nw.dataset.v = val; nw.dataset.l = val;
    nw.querySelector('b').textContent = `Use “${val}”`;
  }
}
const items = pk => [...pk.querySelectorAll('.pk-pop .pk-o:not([hidden]), .pk-pop .pk-day')];

document.addEventListener('click', e => {
  const t = e.target;
  const btn = t.closest('.pk-btn');
  if (btn) { const pk = btn.closest('.pk'); if (pk.classList.contains('open')) closePk(pk); else openPk(pk); return; }
  const o = t.closest('.pk-o');
  if (o) { choose(o.closest('.pk'), o.dataset.v); return; }
  const day = t.closest('.pk-day');
  if (day) { choose(day.closest('.pk'), day.dataset.v); return; }
  const nav = t.closest('.pk-mnav');
  if (nav) {
    const pk = nav.closest('.pk');
    const d = parseYmd(`${pk.dataset.month}-01`);
    const ym = ymd(new Date(d.getFullYear(), d.getMonth() + +nav.dataset.n, 1)).slice(0, 7);
    pk.dataset.month = ym;
    pk.querySelector('.pk-cal').innerHTML = monthHTML(ym, pk.querySelector('input[type="hidden"]').value);
    pk.querySelector(`.pk-mnav[data-n="${nav.dataset.n}"]`).focus({ preventScroll: true });
    return;
  }
  if (!t.closest('.pk')) document.querySelectorAll('.pk.open').forEach(p => closePk(p));
});
document.addEventListener('input', e => { if (e.target.matches && e.target.matches('.pk-q input')) filter(e.target.closest('.pk'), e.target.value); });
document.addEventListener('focusin', e => { document.querySelectorAll('.pk.open').forEach(p => { if (!p.contains(e.target)) closePk(p); }); });
document.addEventListener('keydown', e => {
  const pk = e.target.closest ? e.target.closest('.pk') : null;
  if (!pk) return;
  const open = pk.classList.contains('open');
  if (!open) {
    if (e.target.classList.contains('pk-btn') && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) { e.preventDefault(); openPk(pk); }
    return;
  }
  if (e.key === 'Escape') { e.preventDefault(); e.stopImmediatePropagation(); closePk(pk, true); return; }
  if (e.key === 'Tab') { closePk(pk); return; }
  const inSearch = e.target.matches('.pk-q input');
  if (e.key === 'Enter' && inSearch) { e.preventDefault(); const first = items(pk).find(o => !o.classList.contains('add')); if (first) first.click(); return; }
  const list = items(pk);
  const i = list.indexOf(e.target);
  const isDay = e.target.classList.contains('pk-day');
  let n = null;
  if (e.key === 'ArrowDown') n = inSearch ? 0 : isDay ? i + 7 : i + 1;
  if (e.key === 'ArrowUp') n = isDay ? i - 7 : i - 1;
  if (e.key === 'ArrowRight' && isDay) n = i + 1;
  if (e.key === 'ArrowLeft' && isDay) n = i - 1;
  if (e.key === 'Home') n = 0;
  if (e.key === 'End') n = list.length - 1;
  if (n === null) return;
  e.preventDefault();
  if (n < 0 && pk.querySelector('.pk-q input')) { pk.querySelector('.pk-q input').focus(); return; }
  const target = list[Math.max(0, Math.min(list.length - 1, n))];
  if (target) target.focus({ preventScroll: false });
}, true);
