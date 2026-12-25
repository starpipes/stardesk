// Small UI helpers: escaping, icons, toast and sheets.
export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const CLOUD = '<path d="M7 18h10a4 4 0 0 0 .5-7.97A6 6 0 0 0 6.1 9.2 4.5 4.5 0 0 0 7 18z"/>';
const P = {
  home: '<path d="M3 10.5L12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z"/>',
  tasks: '<rect x="3" y="4" width="18" height="16" rx="3"/><path d="M7.5 12l3 3 6-6"/>',
  team: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20a6.5 6.5 0 0 1 13 0"/><path d="M16 4.6a3.5 3.5 0 0 1 0 6.8M21.5 20a6.5 6.5 0 0 0-4-6"/>',
  calendar: '<rect x="3" y="5" width="18" height="16" rx="3"/><path d="M3 10h18M8 3v4M16 3v4"/>',
  chat: '<path d="M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.6A8 8 0 1 1 21 12z"/>',
  grid: '<rect x="4" y="4" width="6" height="6" rx="1.5"/><rect x="14" y="4" width="6" height="6" rx="1.5"/><rect x="4" y="14" width="6" height="6" rx="1.5"/><rect x="14" y="14" width="6" height="6" rx="1.5"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/>',
  bell: '<path d="M6 8a6 6 0 1 1 12 0c0 7 3 9 3 9H3s3-2 3-9"/><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
  right: '<path d="M9 6l6 6-6 6"/>',
  left: '<path d="M15 6l-6 6 6 6"/>',
  x: '<path d="M6 6l12 12M18 6L6 18"/>',
  trash: '<path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/>',
  repeat: '<path d="M17 2l4 4-4 4"/><path d="M3 11V9a3 3 0 0 1 3-3h15"/><path d="M7 22l-4-4 4-4"/><path d="M21 13v2a3 3 0 0 1-3 3H3"/>',
  cloud: CLOUD,
  cloudCheck: CLOUD + '<path d="M9.5 13.2l2 2 3.5-3.5"/>',
  cloudOff: '<path d="M3 3l18 18"/><path d="M8.6 6.5A6 6 0 0 1 17.5 10a4 4 0 0 1 2.6 6.8M17 18H7a4.5 4.5 0 0 1-1.7-8.7"/>',
  device: '<rect x="6" y="2.5" width="12" height="19" rx="2.5"/><path d="M11 18.5h2"/>',
  settings: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>',
  download: '<path d="M12 4v11M7 10l5 5 5-5M5 20h14"/>',
  upload: '<path d="M12 20V9M7 14l5-5 5 5M5 4h14"/>',
  logout: '<path d="M15 4h3a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-3M10 17l-5-5 5-5M5 12h11"/>',
  bank: '<path d="M3 10l9-6 9 6"/><path d="M5 10v8M9.5 10v8M14.5 10v8M19 10v8M3 21h18"/>',
  trend: '<path d="M4 19h16"/><path d="M6 15l4-4 3 3 5-6"/>',
  receipt: '<path d="M6 3h12v18l-3-2-3 2-3-2-3 2z"/><path d="M9 8h6M9 12h6"/>',
  install: '<rect x="5" y="2.5" width="14" height="19" rx="2.5"/><path d="M12 7v7M9 11l3 3 3-3"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 8h.01"/>',
  refresh: '<path d="M20 11a8 8 0 0 0-14.9-3M4 4v4h4"/><path d="M4 13a8 8 0 0 0 14.9 3M20 20v-4h-4"/>',
  arrowR: '<path d="M5 12h14M13 6l6 6-6 6"/>',
  arrowL: '<path d="M19 12H5M11 6l-6 6 6 6"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
  moon: '<path d="M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z"/>',
  more: '<circle cx="5" cy="12" r="1.6"/><circle cx="12" cy="12" r="1.6"/><circle cx="19" cy="12" r="1.6"/>',
  lock: '<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/>',
  clip: '<path d="M21 11.5l-8.6 8.6a5.5 5.5 0 0 1-7.8-7.8l9.2-9.2a3.7 3.7 0 0 1 5.2 5.2l-9.2 9.2a1.8 1.8 0 0 1-2.6-2.6l8.5-8.5"/>',
  file: '<path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5M9 13h6M9 17h4"/>',
  user: '<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>',
  filter: '<path d="M4 6h16M7 12h10M10 18h4"/>',
  share: '<circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><path d="M8.6 13.5l6.8 4M15.4 6.5l-6.8 4"/>',
  print: '<path d="M6 9V3h12v6"/><rect x="3" y="9" width="18" height="8" rx="2"/><path d="M6 14h12v7H6z"/>',
  pin: '<path d="M12 21s-7-6.2-7-12a7 7 0 0 1 14 0c0 5.8-7 12-7 12z"/><circle cx="12" cy="9" r="2.5"/>',
  pencil: '<path d="M4 20h4L19 9l-4-4L4 16z"/><path d="M14 6l4 4"/>',
  sheet: '<rect x="3" y="3" width="18" height="18" rx="2"/><path d="M3 9h18M3 15h18M9 3v18"/>',
  flag: '<path d="M5 21V4M5 4h11l-2 4 2 4H5"/>',
  copy: '<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2"/>',
  link: '<path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1"/><path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"/>',
  down: '<path d="M6 9l6 6 6-6"/>',
  up: '<path d="M12 19V5M6 11l6-6 6 6"/>',
  car: '<path d="M4 16.500v-4.500l2-5a1.500 1.500 0 0 1 1.400-1h9.200a1.500 1.500 0 0 1 1.400 1l2 5v4.500z"/><path d="M4 12h16M6 16.500V19M18 16.500V19"/><path d="M7.500 14.300h.01M16.500 14.300h.01"/>',
  bed: '<path d="M3 19V6M3 15h18M21 19v-6a3 3 0 0 0-3-3h-7v5"/><circle cx="7" cy="11" r="1.800"/>',
  food: '<path d="M7 3v18M4 3v5a3 3 0 0 0 6 0V3"/><path d="M17 21v-7M17 14c-2 0-3-2-3-5s1.500-6 3-6z"/>',
  plane: '<path d="M21 4.200c-.8-.8-2.300-.5-3.200.4L14.300 8 5.500 5.500 4 7l7 4.300L7.500 15 5 14.600 3.800 15.800 7 17l1.200 3.200L9.400 19 9 16.500l3.700-3.500L17 20l1.500-1.500L16 9.700l3.500-3.500c.9-.9 1.500-1.500 1.500-2z"/>',
  eye: '<path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
  eyeOff: '<path d="M3 3l18 18"/><path d="M10.6 5.1A10.4 10.4 0 0 1 12 5c6.5 0 10 7 10 7a17 17 0 0 1-3.2 4.2M6.6 6.6C3.9 8.3 2 12 2 12s3.5 7 10 7a9.7 9.7 0 0 0 5.4-1.6"/><path d="M9.9 9.9a3 3 0 0 0 4.2 4.2"/>',
  video: '<rect x="2.5" y="6" width="13" height="12" rx="3"/><path d="M15.5 10.5l6-3.5v10l-6-3.5"/>',
  mail: '<rect x="3" y="5" width="18" height="14" rx="3"/><path d="M3.5 7l8.5 6 8.5-6"/>',
  tag: '<path d="M3 12V4a1 1 0 0 1 1-1h8l9 9-9 9z"/><circle cx="8" cy="8" r="1.6"/>',
  palm: '<path d="M12 22V11"/><path d="M12 11C10 7 6 6 3 7c2-3 7-4 9 0 2-4 7-3 9 0-3-1-7 0-9 4z"/>',
  gift: '<rect x="4" y="11" width="16" height="10" rx="1"/><rect x="3" y="7" width="18" height="4" rx="1"/><path d="M12 7v14"/><path d="M12 7c-1-3-3-4-4.5-4S5 5 7 7M12 7c1-3 3-4 4.5-4S19 5 17 7"/>'
};
// The logo: a black tile with a white "S" and an orange star, like the app icon.
export const MARK = '<span class="bmark" aria-hidden="true"><b>S</b><svg viewBox="0 0 100 100"><polygon points="50,4 61,37 96,37 68,58 79,92 50,71 21,92 32,58 4,37 39,37" fill="#FF6A2B"/></svg></span>';
export function icon(name, cls = '') {
  return `<svg class="ic ${cls}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${P[name] || ''}</svg>`;
}
const STAR_PTS = '50,2 61.17,34.63 95.65,35.17 68.07,55.87 78.21,88.83 50,69 21.79,88.83 31.93,55.87 4.35,35.17 38.83,34.63';
const STAR_FACETS = 'M50 50L50 2L61.17 34.63Z M50 50L95.65 35.17L68.07 55.87Z M50 50L78.21 88.83L50 69Z M50 50L21.79 88.83L31.93 55.87Z M50 50L4.35 35.17L38.83 34.63Z';
export const STAR = `<svg class="star" viewBox="0 0 100 100" aria-hidden="true"><polygon points="${STAR_PTS}" fill="none" stroke="currentColor" stroke-width="3" stroke-linejoin="round"/><path fill="currentColor" d="${STAR_FACETS}"/></svg>`;
export const BGSTAR = `<svg class="bgstar" viewBox="0 0 100 100" aria-hidden="true"><polygon points="${STAR_PTS}" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linejoin="round"/><path fill="currentColor" d="${STAR_FACETS}"/></svg>`;

// ---------- toast ----------
let toastTimer = null;
export function toast(msg, opts = {}) {
  const root = document.getElementById('toast-root');
  clearTimeout(toastTimer);
  const acts = opts.actions || (opts.actionLabel ? [{ label: opts.actionLabel, fn: opts.action }] : []);
  root.innerHTML = `<div class="toast" role="status"><span class="tmsg">${esc(msg)}</span><span class="tacts">${acts.map((a, i) => `<button type="button" data-i="${i}">${esc(a.label)}</button>`).join('')}</span></div>`;
  root.querySelectorAll('button[data-i]').forEach(b => b.addEventListener('click', () => {
    clearTimeout(toastTimer);
    root.innerHTML = '';
    acts[+b.dataset.i].fn();
  }));
  toastTimer = setTimeout(() => { root.innerHTML = ''; }, opts.duration || (acts.length ? 5000 : 3000));
}

// ---------- sheets (bottom sheet on phone, dialog on laptop) ----------
let sheetEl = null;
let pushed = false;
let lastFocus = null;
export const isSheetOpen = () => !!sheetEl;

export function openSheet(html, { label = '', focus = null, onMount = null } = {}) {
  const root = document.getElementById('overlay-root');
  if (!sheetEl) {
    lastFocus = document.activeElement;
    history.pushState({ sheet: true }, '');
    pushed = true;
  }
  root.innerHTML = `<div class="ov"><button type="button" class="ov-bg" aria-label="Close" data-s="close"></button><div class="sheet" role="dialog" aria-modal="true" aria-label="${esc(label)}"><div class="grab"></div>${html}</div></div>`;
  sheetEl = root.querySelector('.sheet');
  root.querySelectorAll('[data-s="close"]').forEach(b => b.addEventListener('click', () => closeSheet()));
  if (onMount) onMount(sheetEl);
  const target = focus ? sheetEl.querySelector(focus) : null;
  (target || sheetEl).focus?.({ preventScroll: true });
  if (!target) sheetEl.setAttribute('tabindex', '-1');
  return sheetEl;
}

export function closeSheet({ fromHistory = false } = {}) {
  if (!sheetEl) return;
  document.getElementById('overlay-root').innerHTML = '';
  sheetEl = null;
  if (pushed && !fromHistory) { pushed = false; history.back(); }
  pushed = false;
  if (lastFocus && document.contains(lastFocus)) lastFocus.focus?.({ preventScroll: true });
}

window.addEventListener('popstate', () => { if (sheetEl) closeSheet({ fromHistory: true }); });
document.addEventListener('keydown', e => { if (e.key === 'Escape' && sheetEl) { e.preventDefault(); closeSheet(); } });
