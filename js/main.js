// Star Desk: app start-up, menus and screen switching.
import * as store from './store.js';
import * as sync from './sync.js';
import * as reminders from './reminders.js';
import { CONFIG } from './config.js';
import { esc, icon, MARK, toast, isSheetOpen, closeSheet } from './ui.js';
import { initSwipe, isDragging } from './swipe.js';
import { toggleTask } from './actions.js';
import { openTaskSheet, openSnoozeSheet } from './sheets.js';
import { todayYmd, fmtTime } from './dates.js';
import { isOverdue } from './tasks.js';
import { syncInfo } from './components.js';
import * as Theme from './theme.js';
import { syncPointDays } from './pointsdata.js';
import { seedCompliance, syncComplianceReminders } from './compliance.js';
import { syncDocReminders } from './documents.js';
import * as Gate from './signin.js';
import { me } from './cats.js';
import * as Today from './views/today.js';
import * as Tasks from './views/tasks.js';
import * as More from './views/more.js';
import * as Team from './views/team.js';
import * as Calendar from './views/calendar.js';
import * as Points from './views/points.js';
import * as Facilities from './views/facilities.js';
import * as Loans from './views/loans.js';
import * as Claims from './views/claims.js';
import { toggleDue, showMonth } from './views/compliance.js';
import { seedHolidays } from './holidays.js';
import { openDocument } from './views/documents.js';
import { savePastPlaces } from './places.js';
import { syncTripTodos } from './trips.js';
import * as Google from './gcal.js';
import { openGoogle } from './views/gcal.js';

const ROUTES = {
  today: { view: Today, label: 'Home', icon: 'home' },
  tasks: { view: Tasks, label: 'To do', icon: 'tasks' },
  team: { view: Team, label: 'Team work', short: 'Team', icon: 'team' },
  calendar: { view: Calendar, label: 'Calendar', icon: 'calendar' },
  points: { view: Points, label: 'PFD', icon: 'chat' },
  facilities: { view: Facilities, label: 'Facilities', icon: 'bank' },
  loans: { view: Loans, label: 'Term loans', icon: 'trend' },
  claims: { view: Claims, label: 'Visits & claims', icon: 'receipt' },
  more: { view: More, label: 'Settings', short: 'More', icon: 'more' }
};
// Laptop: one menu across the top. Finance covers facilities and term loans.
const TOP = [['today', 'Home'], ['tasks', 'To do'], ['team', 'Team work'], ['points', 'PFD'], ['calendar', 'Calendar'], ['facilities', 'Finance', ['facilities', 'loans']], ['claims', 'Visits & claims']];
// Phone: five buttons at the bottom. Calendar, finance and claims live under More.
const BOTTOM = ['today', 'tasks', 'team', 'points', 'more'];

let route = 'today';
let params = [];
let pendingRender = false;
const viewEl = document.getElementById('view');
const WIDE = window.matchMedia('(min-width: 900px)');

const ctx = () => ({ today: todayYmd(), sync: sync.getState(), route, params, wide: WIDE.matches, info: ROUTES[route], render });

function badges() {
  const today = todayYmd();
  const ts = store.list('task');
  return {
    open: ts.filter(t => !t.done && t.due_date && t.due_date <= today).length,
    overdue: ts.filter(t => isOverdue(t, today)).length,
    workLate: store.list('work').filter(w => Team.isLate(w, today)).length,
    points: Points.openPoints().length,
    finance: Facilities.financeAttention(today)
  };
}

function topHTML() {
  const b = badges();
  const s = syncInfo(sync.getState());
  const dark = Theme.current() === 'dark';
  const modeLabel = dark ? 'Switch to light mode' : 'Switch to dark mode';
  const late = { tasks: b.overdue, team: b.workLate, facilities: b.finance };
  const nav = TOP.map(([k, label, also]) => {
    const on = also ? also.includes(route) : route === k;
    const n = late[k];
    return `<a href="#/${k}" ${on ? 'aria-current="page"' : ''}>${esc(label.toUpperCase())}${n ? `<span class="nb" title="${n} need attention">${n}</span>` : ''}</a>`;
  }).join('');
  return `<div class="top-in">
    <a class="brand" href="#/today" aria-label="Star Desk, home">${MARK}<b class="wm">STAR DESK</b></a>
    <nav class="tnav" aria-label="Main menu">${nav}</nav>
    <div class="top-acts">
      <button type="button" class="tbtn" data-act="theme" aria-label="${modeLabel}" title="${modeLabel}">${icon('sun', 'ic-sun')}${icon('moon', 'ic-moon')}</button>
      <a class="tbtn sync-btn" href="#/more" aria-label="${esc(s.label)}" title="${esc(s.label)}">${icon(s.icon)}</a>
      <a class="me-av" href="#/more" aria-label="Settings · ${esc(s.label)}" title="Settings · ${esc(s.label)}" ${route === 'more' ? 'aria-current="page"' : ''}>${esc(me().name.charAt(0).toUpperCase())}<i class="av-dot ${s.tone}" aria-hidden="true"></i></a>
    </div>
  </div>`;
}

function bnavHTML() {
  const b = badges();
  const active = ['calendar', 'facilities', 'loans', 'claims'].includes(route) ? 'more' : route;
  return BOTTOM.map(k => {
    const R = ROUTES[k];
    const n = { tasks: b.overdue, team: b.workLate, more: b.finance }[k];
    const badge = n ? `<span class="badge">${n}</span>` : '';
    return `<a href="#/${k}" ${active === k ? 'aria-current="page"' : ''}><span class="pi">${icon(R.icon)}${badge}</span>${esc((R.short || R.label).toUpperCase())}</a>`;
  }).join('');
}

function render(scrollTop = false) {
  if (isDragging()) { pendingRender = true; return; }
  pendingRender = false;
  // signing in is needed once on each device
  if (Gate.needed()) { if (isSheetOpen()) closeSheet(); Gate.show(); return; }
  const wasGated = document.body.classList.contains('gated');
  Gate.hide();
  if (wasGated) scrollTop = true;
  const R = ROUTES[route];
  document.getElementById('side').innerHTML = topHTML();
  document.getElementById('bnav').innerHTML = bnavHTML();
  // keep focus, caret and typed values across the redraw
  const a = document.activeElement;
  const fid = a && viewEl.contains(a) && a.id ? a.id : null;
  let s0 = null, s1 = null;
  try { if (fid) { s0 = a.selectionStart; s1 = a.selectionEnd; } } catch { /* not a text field */ }
  const kept = {};
  viewEl.querySelectorAll('[data-keep]').forEach(i => { if (i.id) kept[i.id] = i.value; });
  viewEl.innerHTML = R.view.render(ctx());
  for (const [id, v] of Object.entries(kept)) { const i = document.getElementById(id); if (i) i.value = v; }
  if (fid) {
    const el = document.getElementById(fid);
    if (el) { el.focus({ preventScroll: true }); try { if (s0 != null) el.setSelectionRange(s0, s1); } catch { /* ignore */ } }
  }
  if (R.view.mount) R.view.mount(viewEl, ctx());
  document.title = route === 'today' ? 'Star Desk' : `${R.label} · Star Desk`;
  if (scrollTop) window.scrollTo(0, 0);
}

// Opens whatever a reminder points at: a task's details, or an event in the calendar.
function openRecord(id) {
  const r = store.get(id);
  if (!r) return;
  if (r.kind === 'event' && r.auto === 'points') {
    location.hash = r.person_id ? `#/points/${r.person_id}` : '#/points';
    return;
  }
  // a compliance or document reminder opens its Finance screen
  if (r.kind === 'event' && (r.auto === 'compliance' || r.auto === 'doc')) {
    const docs = r.auto === 'doc';
    if (!docs && r.due) showMonth(r.due.slice(0, 7));
    history.replaceState(null, '', docs ? '#/facilities/docs' : '#/facilities/compliance');
    route = 'facilities'; params = [docs ? 'docs' : 'compliance'];
    render(true);
    if (docs && r.doc_id) openDocument(r.doc_id);
    return;
  }
  if (r.kind === 'event') {
    Calendar.showDay(r.date);
    history.replaceState(null, '', '#/calendar');
    route = 'calendar'; params = [];
    render(true);
    Calendar.openEventSheet(id);
    return;
  }
  openTask(id);
}

// A PFD follow-up opens its point; any other task opens its details.
function openTask(id) {
  const t = store.get(id);
  if (t && t.link && t.link.kind === 'point' && store.get(t.link.id)) return Points.openPointSheet(t.link.id);
  openTaskSheet(id);
}

function onRoute() {
  const parts = location.hash.replace(/^#\/?/, '').split('/');
  if (parts[0] === 'act' && parts[2]) {
    history.replaceState(null, '', '#/today');
    route = 'today'; params = [];
    render(true);
    if (reminders.handleAction(parts[1], parts[2]) === 'open') openRecord(parts[2]);
    return;
  }
  // app icon shortcuts: #/tasks/new, #/points/new, #/claims/new open the add form on that screen
  const NEW = { tasks: () => openTaskSheet(null), points: () => Points.actions.newPoint(), claims: () => Claims.actions.newVisit() };
  // Add expense, from the app icon, opens over the trips list
  if (parts[0] === 'claims' && parts[1] === 'expense') {
    if (isSheetOpen()) closeSheet({ fromHistory: true });
    history.replaceState(null, '', '#/claims/trips');
    route = 'claims'; params = ['trips'];
    render(true);
    if (!Gate.needed()) Claims.actions.newExpense();
    return;
  }
  if (parts[1] === 'new' && NEW[parts[0]]) {
    if (isSheetOpen()) closeSheet({ fromHistory: true });
    history.replaceState(null, '', `#/${parts[0]}`);
    route = parts[0]; params = [];
    render(true);
    if (!Gate.needed()) NEW[parts[0]]();
    return;
  }
  const next = ROUTES[parts[0]] ? parts[0] : 'today';
  const nextParams = ROUTES[parts[0]] ? parts.slice(1).filter(Boolean) : [];
  if (isSheetOpen()) closeSheet({ fromHistory: true });
  const changed = next !== route || nextParams.join('/') !== params.join('/');
  if (next !== route) ROUTES[route]?.view?.leave?.();
  route = next;
  params = nextParams;
  render(changed);
}

// ---------- events ----------
const GLOBAL = {
  toggle: el => toggleTask(el.dataset.id),
  edit: el => openTask(el.dataset.id),
  openClaim: el => { if (el.dataset.trip) { location.hash = `#/claims/trip/${el.dataset.trip}`; return; } Claims.showMonth(el.dataset.m); if (route === 'claims') return true; location.hash = '#/claims'; },
  snooze: el => openSnoozeSheet(el.dataset.id),
  newTask: () => openTaskSheet(null, { due_date: route === 'today' ? Today.selectedDay() : todayYmd() }),
  theme: () => { Theme.toggle(); return true; },
  goto: el => { location.hash = el.dataset.href; },
  compDone: el => toggleDue(el),
  openComp: el => { showMonth(el.dataset.due.slice(0, 7)); location.hash = '#/facilities/compliance'; },
  openDocRec: el => openDocument(el.dataset.id),
  openG: el => openGoogle(el.dataset.id),
  gNow: () => { Google.refresh(true); },
  gSetup: () => { location.hash = '#/more/email'; }
};

document.addEventListener('click', e => {
  const el = e.target.closest('[data-act]');
  if (!el || !el.closest('#view, #side, #bnav')) return;
  const act = el.dataset.act;
  const v = ROUTES[route].view;
  const fn = (v.actions && v.actions[act]) || GLOBAL[act];
  if (!fn) return;
  const res = fn(el, e, ctx());
  if (res === true) render();
});
document.addEventListener('input', e => { if (viewEl.contains(e.target)) ROUTES[route].view.onInput?.(e, ctx()); });
document.addEventListener('change', e => { if (viewEl.contains(e.target)) ROUTES[route].view.onChange?.(e, ctx()); });
document.addEventListener('submit', e => {
  if (!viewEl.contains(e.target)) return;
  e.preventDefault();
  ROUTES[route].view.onSubmit?.(e, ctx());
});
document.addEventListener('keydown', e => {
  if (e.ctrlKey || e.metaKey || e.altKey || isSheetOpen() || document.body.classList.contains('gated')) return;
  const tag = (document.activeElement && document.activeElement.tagName) || '';
  if (/INPUT|TEXTAREA|SELECT/.test(tag)) return;
  if (e.key === 'n' || e.key === 'N') { e.preventDefault(); GLOBAL.newTask(); }
  if (e.key === '/') {
    const box = document.getElementById('qa-in') || document.getElementById('tk-q') || document.getElementById('pq-in') || document.getElementById('wk-q');
    if (box) { e.preventDefault(); box.focus(); }
  }
});

initSwipe({
  right: id => toggleTask(id),
  left: id => openSnoozeSheet(id),
  onEnd: () => { if (pendingRender) render(); }
});

// ---------- first run: three sample tasks that teach the gestures ----------
function seedIfNeeded() {
  if (store.getMeta('seeded')) return;
  store.setMeta('seeded', true);
  if (store.list('task').length) return;
  const t = todayYmd();
  const old = '2000-01-01T00:00:00.000Z';
  [
    ['5d1e0c1a-0001-4a5a-9a00-5ad15c000001', 'Swipe me right to finish', 'A sample task. On the laptop, click the circle instead.'],
    ['5d1e0c1a-0001-4a5a-9a00-5ad15c000002', 'Swipe me left to be reminded later', 'Pick a time: the task moves there and reminds you.'],
    ['5d1e0c1a-0001-4a5a-9a00-5ad15c000003', 'Tap me to see the details', 'Each task can have a date, time, reminder, priority, category, repeat and notes.']
  ].forEach(([id, title, notes]) => store.create('task', { title, notes, due_date: t, due_time: null, priority: null, category: 'Getting started', repeat: 'none', remind: 'none', remind_at: null, done: false }, { id, updated_at: old, dirty: false, silent: true }));
}

// ---------- installable app ----------
window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); window.__sdInstall = e; if (route === 'more') render(); });
window.addEventListener('appinstalled', () => { window.__sdInstall = null; toast('Star Desk is installed'); render(); });

if ('serviceWorker' in navigator) {
  window.addEventListener('load', async () => {
    try {
      const hadController = !!navigator.serviceWorker.controller;
      const reg = await navigator.serviceWorker.register('sw.js');
      let refreshing = false;
      navigator.serviceWorker.addEventListener('controllerchange', () => {
        if (!hadController || refreshing) return;
        refreshing = true;
        store.flush();
        location.reload();
      });
      const offer = w => toast('A new version of Star Desk is ready', { actions: [{ label: 'Update', fn: () => w.postMessage('skipWaiting') }], duration: 20000 });
      if (reg.waiting && hadController) offer(reg.waiting);
      reg.addEventListener('updatefound', () => {
        const w = reg.installing;
        if (w) w.addEventListener('statechange', () => { if (w.state === 'installed' && navigator.serviceWorker.controller) offer(w); });
      });
      setInterval(() => reg.update().catch(() => {}), 3600000);
    } catch (err) { console.warn('Offline support is not available', err); }
  });
  navigator.serviceWorker.addEventListener('message', e => {
    const d = e.data || {};
    if (d.type === 'notif' && d.id && reminders.handleAction(d.action, d.id) === 'open') openRecord(d.id);
  });
}

// ---------- start ----------
Theme.apply();
store.load();
Google.load();
seedIfNeeded();
seedCompliance();
store.subscribe(() => render());
// Hidden reminder events: 10:00 AM for dated PFD points, compliance due dates and documents that
// end; and the monthly claim to-do. Kept in step after any change made on this device, once the
// cloud copy has been read, and again when the date changes.
const keepReminders = () => {
  for (const f of [syncPointDays, syncComplianceReminders, syncDocReminders]) { try { f(); } catch (e) { console.warn(e); } }
  // the claim to-do waits for the cloud copy, so a new device does not make one already done elsewhere
  if (remDay) for (const f of [Claims.syncClaimTodo, syncTripTodos, savePastPlaces]) { try { f(); } catch (e) { console.warn(e); } }
};
let pdTimer = null;
store.subscribe(src => { if (src !== 'local') return; clearTimeout(pdTimer); pdTimer = setTimeout(keepReminders, 400); });
let remDay = null;
const dailyReminders = () => {
  const d = todayYmd(); if (remDay === d) return; remDay = d;
  try { seedHolidays(); } catch (e) { console.warn(e); }
  keepReminders();
};
sync.onChange(() => { if (sync.getState().status === 'synced') dailyReminders(); render(); });
setTimeout(() => { if (sync.getState().status !== 'syncing') dailyReminders(); }, 15000);
// Google Calendar: read again when the app opens or comes back, and every 10 minutes while it is open
const readGoogle = () => { if (document.visibilityState === 'visible' && !Gate.needed()) Google.refresh(); };
Google.onChange(() => render());
store.subscribe(src => { if (src === 'remote') readGoogle(); });
window.addEventListener('online', readGoogle);
document.addEventListener('visibilitychange', readGoogle);
setInterval(readGoogle, 600000);
setTimeout(readGoogle, 1500);
WIDE.addEventListener('change', () => render());
window.addEventListener('hashchange', onRoute);
window.addEventListener('pagehide', () => store.flush());
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') store.flush(); else render(); });
let lastMinute = new Date().getMinutes();
setInterval(() => {
  const m = new Date().getMinutes();
  if (m === lastMinute) return;
  lastMinute = m;
  if (remDay && remDay !== todayYmd()) dailyReminders();
  const tag = (document.activeElement && document.activeElement.tagName) || '';
  if (!isSheetOpen() && !/INPUT|TEXTAREA|SELECT/.test(tag)) render();
}, 10000);
onRoute();
sync.init();
reminders.start(t => {
  if (t.kind === 'event') {
    toast(`${t.time ? fmtTime(t.time) + ' · ' : ''}${t.title}`, { actions: [{ label: 'Open', fn: () => openRecord(t.id) }], duration: 12000 });
    return;
  }
  toast(`Reminder: ${t.title}`, {
    actions: [{ label: 'Done', fn: () => toggleTask(t.id) }, { label: 'Later', fn: () => openSnoozeSheet(t.id) }],
    duration: 12000
  });
});
if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
