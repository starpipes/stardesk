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
    html += `<button type="button" class="pk-o${o.add ? ' add' : ''}" role="option" aria-selected="${sel}" data-v="${esc(key(o.value))}" data-l="${esc(o.short || o.label)}" data-n="${esc(String(o.label || '').toLowerCase())}" data-r="${esc(`${o.sub || ''} ${o.t || ''} ${o.avatar ? o.group || '' : ''}`.toLowerCase())}"${o.avatar ? ' data-person="1"' : ''} data-t="${esc(`${o.label} ${o.sub || ''} ${o.t || ''}`.toLowerCase())}">${o.add ? `${icon('plus')}<span class="pk-ot"><b>${esc(o.label)}</b></span>` : optBody(o)}${icon('check', 'pk-ck')}</button>`;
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
    const above = r.top - (window.matchMedia('(min-width: 900px)').matches ? 100 : 72);
    if (below < need && above >= need) pk.classList.add('up');
    else if (below < need) reveal = true;
  }
  const q = pop.querySelector('.pk-q input');
  if (q) { q.value = ''; pk.dataset.inside = ''; filter(pk, ''); }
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
// How well an option matches what was typed: 0 the name starts with it, 1 a later word of the
// name does, 2 a word of the role or group does, 3 it is somewhere inside; -1 no match.
const words = s => String(s || '').split(/[^a-z0-9]+/).filter(Boolean);
function rankOf(o, q) {
  const name = o.dataset.n || (o.dataset.l || '').toLowerCase();
  if (name.startsWith(q)) return 0;
  if (words(name).some(w => w.startsWith(q))) return 1;
  if (words(o.dataset.r).some(w => w.startsWith(q))) return 2;
  if (name.includes(q) || (o.dataset.t || '').includes(q)) return 3;
  return -1;
}
const rankHead = text => { const h = document.createElement('div'); h.className = 'pk-g pk-rh'; h.setAttribute('role', 'presentation'); h.textContent = text; return h; };

function filter(pk, raw) {
  const q = raw.trim().toLowerCase();
  const list = pk.querySelector('.pk-list');
  // put the list back in its first order (with its group headings) before ranking again
  list.querySelectorAll('.pk-rh').forEach(h => h.remove());
  const kids = [...list.children];
  if (kids.some(c => c.dataset.i === undefined)) kids.forEach((c, i) => { c.dataset.i = i; });
  kids.sort((a, b) => a.dataset.i - b.dataset.i).forEach(c => list.appendChild(c));
  let exact = false;
  const opts = [...list.querySelectorAll('.pk-o:not(.pk-new)')];
  if (!q) {
    opts.forEach(o => { o.hidden = false; });
    list.querySelectorAll('.pk-g').forEach(g => { g.hidden = false; });
  } else {
    const ranked = [[], [], [], []];
    for (const o of opts) {
      if (o.classList.contains('add')) { o.hidden = false; continue; }
      const r = rankOf(o, q);
      o.hidden = r < 0;
      if (r >= 0) ranked[r].push(o);
      if (o.dataset.v.toLowerCase() === q || (o.dataset.l || '').toLowerCase() === q) exact = true;
    }
    list.querySelectorAll('.pk-g').forEach(g => { g.hidden = true; });
    const people = opts.some(o => o.dataset.person);
    const typed = raw.trim();
    // people: names first, then role or group; a match in the middle of a name waits
    // behind a button until three letters are typed
    const showInside = !people || q.length >= 3 || pk.dataset.inside === q;
    const sections = people
      ? [[`Name starts with “${typed}”`, [...ranked[0], ...ranked[1]]], ['Role or group', ranked[2]], ['Inside the name', showInside ? ranked[3] : []]]
      : [[`Starts with “${typed}”`, [...ranked[0], ...ranked[1]]], ['Also matches', [...ranked[2], ...ranked[3]]]];
    const tail = [...list.querySelectorAll('.pk-o.add'), ...list.querySelectorAll('.pk-new')];
    for (const [title, os] of sections) {
      if (!os.length) continue;
      list.appendChild(rankHead(title));
      os.forEach(o => list.appendChild(o));
    }
    if (!showInside && ranked[3].length) {
      ranked[3].forEach(o => { o.hidden = true; list.appendChild(o); });
      const more = document.createElement('button');
      more.type = 'button';
      more.className = 'pk-more pk-rh';
      more.dataset.q = q;
      more.textContent = `Show ${ranked[3].length} more with “${typed}” inside a name`;
      list.appendChild(more);
    }
    tail.forEach(o => list.appendChild(o));
  }
  const nw = pk.querySelector('.pk-new');
  if (nw) {
    const val = raw.trim();
    nw.hidden = !val || exact;
    nw.dataset.v = val; nw.dataset.l = val;
    nw.querySelector('b').textContent = `Use “${val}”`;
  }
}
const items = pk => [...pk.querySelectorAll('.pk-pop .pk-o:not([hidden]), .pk-pop .pk-more, .pk-pop .pk-day')];

document.addEventListener('click', e => {
  const t = e.target;
  const btn = t.closest('.pk-btn');
  if (btn) { const pk = btn.closest('.pk'); if (pk.classList.contains('open')) closePk(pk); else openPk(pk); return; }
  const more = t.closest('.pk-more');
  if (more) {
    const pk = more.closest('.pk');
    const inp = pk.querySelector('.pk-q input');
    const before = new Set(pk.querySelectorAll('.pk-list .pk-o:not([hidden])'));
    pk.dataset.inside = more.dataset.q;
    filter(pk, inp ? inp.value : more.dataset.q);
    const first = [...pk.querySelectorAll('.pk-list .pk-o:not([hidden])')].find(o => !before.has(o));
    if (first) first.focus({ preventScroll: false });
    return;
  }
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
