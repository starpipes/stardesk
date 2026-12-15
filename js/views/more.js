// Settings (called More on the phone): profile, people, categories, claims, holidays,
// look, reminders, account and backup. The phone lists the sections; the laptop shows
// them in a side menu.
import * as store from '../store.js';
import * as sync from '../sync.js';
import * as reminders from '../reminders.js';
import { CONFIG } from '../config.js';
import { esc, icon, toast, openSheet, closeSheet } from '../ui.js';
import { todayYmd, ago, parseYmd, plural, addDays, dm, DOW_S, MON_S } from '../dates.js';
import { lateDues, todayDues, duesBetween } from '../compliance.js';
import { docsDue } from '../documents.js';
import { pageHead, syncInfo, empty } from '../components.js';
import { GROUPS, avatar, listPeople, openPersonSheet, nameRank } from '../people.js';
import { fmtShort } from '../money.js';
import { renewalsDue } from './facilities.js';
import { getCfg, saveCfg, openPlaceSheet, placeList } from './claims.js';
import { holidaysBetween, openHolidaySheet, openImportSheet } from './calendar.js';
import { me, saveMe, listCats, saveCats, addCat, renameCat, removeCat, usage, colorPair, COLORS } from '../cats.js';
import * as Theme from '../theme.js';

const st = { mode: 'signin', busy: false, pushOn: null, pgroup: 'all', pq: '', newColor: 0, hy: null };
const standalone = () => window.matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;

const CNAME = { blu: 'Blue', pur: 'Purple', teal: 'Teal', amb: 'Amber', rose: 'Rose', grn: 'Green', or: 'Orange', red: 'Red', slate: 'Grey' };
const SECTIONS = [
  ['profile', 'Profile', 'user', 't-or'],
  ['people', 'People', 'team', 't-violet'],
  ['categories', 'Categories', 'tag', 't-teal'],
  ['claims', 'Claims', 'receipt', 't-rose'],
  ['holidays', 'Holidays', 'flag', 't-amber'],
  ['look', 'Look', 'sun', 't-or'],
  ['reminders', 'Reminders', 'bell', 't-amber'],
  ['account', 'Account and sync', 'cloud', 't-blue'],
  ['backup', 'Backup', 'download', 't-green']
];
function secSub(k, ctx) {
  const m = me();
  switch (k) {
    case 'profile': return `${m.name} · ${m.title}`;
    case 'people': { const n = listPeople().length; return n ? `${plural(n, 'person').replace('persons', 'people')} · team, management, auditors` : 'Team, management, auditors'; }
    case 'categories': return `${plural(listCats().length, 'category').replace('categorys', 'categories')} · To do and Team work`;
    case 'claims': return `${placeList().length} places · rates and form details`;
    case 'holidays': { const y = todayYmd().slice(0, 4); const n = holidaysBetween(`${y}-01-01`, `${y}-12-31`).length; return n ? `${n} in ${y}` : 'Company holiday list'; }
    case 'look': return { dark: 'Dark', light: 'Light', auto: 'Match device' }[Theme.choice()] || 'Dark';
    case 'reminders': return { granted: 'On for this device', denied: 'Blocked on this device', default: 'Off for this device', unsupported: 'Inside the app only' }[reminders.permission()];
    case 'account': return syncInfo(ctx.sync).label;
    case 'backup': return 'Save a copy or restore one';
    default: return '';
  }
}

// ---------- the cards ----------
function syncCard(ctx) {
  const s = ctx.sync;
  const info = syncInfo(s);
  if (!sync.configured()) {
    return `<div class="card"><div class="set-row"><div class="tile t-slate">${icon('device')}</div><div><h3>Saved on this device</h3><p>Your tasks are kept safely on this device. Sync between your phone and laptop gets switched on during setup, with a free Supabase account.</p></div></div></div>`;
  }
  if (!s.user) {
    return `<div class="card"><div class="set-row"><div class="tile t-amber">${icon('cloudOff')}</div><div><h3>Not signed in</h3><p>${esc(info.label)}</p></div></div></div>`;
  }
  return `<div class="card"><div class="set-row"><div class="tile ${info.tone === 'ok' ? 't-green' : 't-amber'}">${icon(info.icon)}</div><div style="min-width:0"><h3>Sync is on</h3><p>Signed in as ${esc(s.user.email || '')}. This device stays signed in.</p><span class="status-line"><span class="dot ${info.tone}"></span>${esc(info.label)}</span></div></div>
    ${s.status === 'error' && s.lastError ? `<div class="note">${icon('info')}<span>${esc(s.lastError)}</span></div>` : ''}
    <div class="acts"><button type="button" class="btn" data-act="syncNow">${icon('refresh')}Sync now</button><button type="button" class="btn ghost" data-act="signOut">${icon('logout')}Sign out</button></div></div>`;
}

function reminderCard(ctx) {
  const p = reminders.permission();
  const text = {
    granted: 'Reminders are on. They pop up while Star Desk is open or was used recently.',
    denied: 'Reminders are blocked for Star Desk. Allow notifications in the browser or phone settings for this app, then come back.',
    default: 'Allow notifications so Star Desk can remind you.',
    unsupported: 'This browser cannot show notifications. Reminders will show inside the app instead.'
  }[p];
  let push = '';
  if (reminders.pushAvailable() && ctx.sync.user && p !== 'denied') {
    push = st.pushOn
      ? `<div class="note">${icon('bell')}<span>Alerts when the app is closed: <b>On</b> for this device. Turn them on once on each device you use.</span></div>
        <div class="acts"><button type="button" class="btn" data-act="pushTest">Test with the app closed</button><button type="button" class="btn" data-act="pushOff">Turn off on this device</button></div>`
      : `<div class="note">${icon('bell')}<span>Alerts when the app is closed: <b>Off</b> for this device. Turn them on so reminders reach you even when Star Desk is not open.</span></div>
        <div class="acts"><button type="button" class="btn primary" data-act="pushOn"${st.pushBusy ? ' disabled' : ''}>Turn on alerts when closed</button></div>`;
  }
  return `<div class="card"><div class="set-row"><div class="tile t-amber">${icon('bell')}</div><div><h3>Reminders</h3><p>${text}</p></div></div>
    ${push}
    <div class="acts">${p === 'default' ? '<button type="button" class="btn primary" data-act="allowNotif">Turn on reminders</button>' : ''}${p === 'granted' ? '<button type="button" class="btn" data-act="testNotif">Send a test reminder</button>' : ''}</div></div>`;
}

function installCard() {
  if (standalone()) return `<div class="card"><div class="set-row"><div class="tile t-green">${icon('check')}</div><div><h3>Installed</h3><p>You are using the Star Desk app.</p></div></div></div>`;
  const can = !!window.__sdInstall;
  return `<div class="card"><div class="set-row"><div class="tile t-blue">${icon('install')}</div><div><h3>Install Star Desk</h3><p>${can ? 'Add Star Desk to this device so it opens like a normal app, with no web address showing.' : 'In Chrome or Edge, open the browser menu (⋮) and choose <b>Install app</b> or <b>Add to Home screen</b>.'}</p></div></div>
    ${can ? '<div class="acts"><button type="button" class="btn primary" data-act="install">Install app</button></div>' : ''}</div>`;
}

const secHead = (title, n = '', extra = '') => `<div class="sec-h"><h2>${esc(title)}${n !== '' ? ` <span class="n">${n}</span>` : ''}</h2>${extra}</div>`;

// ---------- sections ----------
function profileSec(ctx) {
  const m = me();
  const info = syncInfo(ctx.sync);
  return `${secHead('Profile')}
  <div class="card prof"><span class="me-av" aria-hidden="true">${esc(m.name.charAt(0).toUpperCase())}</span><div style="min-width:0"><b>${esc(m.name)}</b><small>${esc(m.title)} · ${esc(m.company)}</small><span class="status-line"><span class="dot ${info.tone}"></span>${esc(ctx.sync.user && ctx.sync.user.email ? ctx.sync.user.email : info.label)}</span></div></div>
  <form class="card tf" data-form="profile" novalidate>
    <div class="grid2">
      <label class="fl"><span>Your name</span><input class="inp" name="name" id="pr-name" value="${esc(m.name)}" autocomplete="name"></label>
      <label class="fl"><span>Designation</span><input class="inp" name="title" id="pr-title" value="${esc(m.title)}" autocomplete="organization-title"></label>
    </div>
    <label class="fl"><span>Company</span><input class="inp" name="company" id="pr-co" value="${esc(m.company)}" autocomplete="organization"></label>
    <p class="hint" style="margin:0">Shown at the top of Today, on the sign-in page and in Settings. The name on the TE-01 claim form is under Claims.</p>
    <div class="acts-l" style="margin-top:0"><button type="submit" class="btn primary">Save profile</button></div>
  </form>`;
}

function peopleSec(ctx) {
  const all = listPeople();
  const counts = { all: all.length };
  for (const g of Object.keys(GROUPS)) counts[g] = all.filter(p => p.group === g).length;
  if (st.pgroup !== 'all' && !counts[st.pgroup]) st.pgroup = 'all';
  const q = st.pq.trim().toLowerCase();
  // names that start with what was typed come first
  const shown = all.filter(p => (st.pgroup === 'all' || p.group === st.pgroup) && (!q || nameRank(p, q) >= 0))
    .map((p, i) => [p, q ? nameRank(p, q) : 0, i]).sort((a, b) => a[1] - b[1] || a[2] - b[2]).map(x => x[0]);
  const segs = [['all', 'All'], ['team', 'Team'], ['management', 'Management'], ['auditors', 'Auditors'], ['other', 'Others']].filter(([k]) => k === 'all' || counts[k]);
  const tools = `<div class="bar" style="margin-top:14px">
      <div class="segs" role="group" aria-label="Show">${segs.map(([k, l]) => `<button type="button" data-act="pgroup" data-v="${k}" aria-pressed="${st.pgroup === k}">${l} <span class="n">${counts[k]}</span></button>`).join('')}</div>
      <label class="search">${icon('search')}<span class="vh">Find a person</span><input id="pp-q" type="search" value="${esc(st.pq)}" placeholder="Find a person" autocomplete="off" data-keep></label>
    </div>`;
  const emailCell = p => (p.email ? `<button type="button" class="lnk" data-act="editPerson" data-id="${p.id}" data-f="email">${esc(p.email)}</button>` : `<button type="button" class="lnk add" data-act="editPerson" data-id="${p.id}" data-f="email">+ Add email</button>`);
  const body = !all.length
    ? empty('No one added yet', 'Add your team, management and auditors once. They are used in Team work and Points.', `<button type="button" class="btn sm primary" data-act="addPerson">${icon('plus')}Add a person</button>`)
    : !shown.length ? empty('No one matches', 'Try another name.')
    : `<div class="ptable-wrap hide-phone"><table class="ptable">
        <thead><tr><th scope="col">Name</th><th scope="col">Role</th><th scope="col">Group</th><th scope="col">Email, for Meet invites</th><th scope="col"><span class="vh">Edit</span></th></tr></thead>
        <tbody>${shown.map(p => `<tr><th scope="row"><span class="pt-n">${avatar(p, 'sm')}<b>${esc(p.name)}</b></span></th><td>${esc(p.role || '')}</td><td><span class="gtag">${esc(GROUPS[p.group] || 'Others')}</span></td><td>${emailCell(p)}</td><td class="r"><button type="button" class="ibtn sm" data-act="editPerson" data-id="${p.id}" aria-label="Edit ${esc(p.name)}" title="Edit">${icon('pencil')}</button></td></tr>`).join('')}</tbody>
      </table></div>
      <div class="plist hide-desk">${shown.map(p => `<button type="button" class="pcard" data-act="editPerson" data-id="${p.id}">${avatar(p, 'lg')}<span class="pc-tx"><b>${esc(p.name)}</b><small>${esc([p.role, GROUPS[p.group]].filter(Boolean).join(' · '))}</small><small class="${p.email ? '' : 'soon'}">${p.email ? esc(p.email) : '+ Add email for Meet invites'}</small></span>${icon('pencil')}</button>`).join('')}</div>`;
  return `${secHead('People', all.length, `<button type="button" class="btn sm primary" data-act="addPerson">${icon('plus')}Add person</button>`)}
    ${tools}
    <div style="margin-top:14px">${body}</div>
    <p class="hint" style="margin-top:12px">An email lets Points send a Google Calendar invite with a Meet link. People are used in Team work and Points.</p>`;
}

function catsSec() {
  const cats = listCats();
  const c = COLORS[st.newColor % COLORS.length];
  return `${secHead('Categories', cats.length)}
    <p class="hint" style="margin-top:6px">One list for To do and Team work. Renaming a category renames it on every task and piece of work.</p>
    <form class="cat-add" data-form="cat" novalidate>
      <button type="button" class="cdot" data-act="newColor" aria-label="Colour of the new category: ${c}. Tap to change" title="Change colour"><i style="background:${colorPair(c)[1]}"></i></button>
      <input class="inp" id="cat-new" name="name" placeholder="New category, e.g. Insurance" autocomplete="off" data-keep>
      <button type="submit" class="btn primary">${icon('plus')}Add</button>
    </form>
    <div class="clist">${cats.map(x => { const u = usage(x.name); const used = [u.tasks ? plural(u.tasks, 'open task') : '', u.work ? `${u.work} open team work` : ''].filter(Boolean).join(' · ') || 'Not used yet'; return `<div class="crow"><i class="cat-dot" style="background:${colorPair(x.color)[1]}"></i><span class="cr-t"><b>${esc(x.name)}</b><small>${esc(used)}</small></span><button type="button" class="ibtn sm" data-act="editCat" data-v="${esc(x.name)}" aria-label="Edit ${esc(x.name)}" title="Edit">${icon('pencil')}</button></div>`; }).join('')}</div>`;
}

function claimsSec() {
  const cfg = getCfg();
  const places = placeList(cfg);
  return `${secHead('Claims')}
    <form class="card tf" data-form="claimcfg" novalidate>
      <h3>Form details</h3>
      <div class="grid2">
        <label class="fl"><span>Name on the form</span><input class="inp" name="name" value="${esc(cfg.name)}" autocomplete="off"></label>
        <label class="fl"><span>Department</span><input class="inp" name="dept" value="${esc(cfg.dept)}" autocomplete="off"></label>
      </div>
      <label class="fl"><span>Company (Excel heading)</span><input class="inp" name="company" value="${esc(cfg.company)}" autocomplete="off"></label>
      <label class="fl"><span>Address line (Excel heading)</span><input class="inp" name="address" value="${esc(cfg.address || '')}" placeholder="Optional" autocomplete="off"></label>
      <h3 style="margin-top:6px">Rate per km</h3>
      <div class="grid2">
        <label class="fl"><span>Car (₹ per km)</span><input class="inp" name="car" inputmode="decimal" value="${esc(cfg.perkm['Car'])}"></label>
        <label class="fl"><span>Two wheeler (₹ per km)</span><input class="inp" name="tw" inputmode="decimal" value="${esc(cfg.perkm['Two Wheeler'])}"></label>
      </div>
      <p class="ferr" data-s="cerr" role="alert" hidden></p>
      <div class="acts-l" style="margin-top:0"><button type="submit" class="btn primary">Save form details and rates</button></div>
    </form>
    <div class="card" style="margin-top:16px">
      <div class="sh"><h3>Places</h3><button type="button" class="btn sm" data-act="addPlace">${icon('plus')}Add place</button></div>
      <p class="hint" style="margin-top:6px">Fixed charge for a round trip from head office. The app shows the full name; the short code is used only on the printed TE-01 form.</p>
      <div class="plc">${places.map(p => `<button type="button" class="plc-r" data-act="editPlace" data-v="${esc(p.code)}"><span class="plc-t"><b>${esc(p.name || p.code)}</b><small>Car ₹${esc(p.car)} · Two wheeler ₹${esc(p.tw)}</small></span><span class="plc-c"><small>on form</small><b>${esc(p.code)}</b></span>${icon('right')}</button>`).join('')}</div>
    </div>
    <div class="note">${icon('info')}<span>Visits already saved keep the amount worked out when they were added.</span></div>`;
}

function holidaysSec(ctx) {
  const y = st.hy || +ctx.today.slice(0, 4);
  const list = holidaysBetween(`${y}-01-01`, `${y}-12-31`);
  return `${secHead('Holidays', list.length, `<span class="hol-y"><button type="button" class="ibtn sm" data-act="hy" data-n="-1" aria-label="Previous year">${icon('left')}</button><b>${y}</b><button type="button" class="ibtn sm" data-act="hy" data-n="1" aria-label="Next year">${icon('right')}</button></span>`)}
    <div class="acts-l"><button type="button" class="btn sm primary" data-act="addHol">${icon('plus')}Add holiday</button><button type="button" class="btn sm" data-act="importHol">${icon('upload')}Import the list</button></div>
    ${list.length ? `<div class="card hl" style="margin-top:14px;padding:8px 18px">${list.map(h => { const d = parseYmd(h.date); return `<button type="button" class="hl-r" data-act="editHol" data-id="${h.id}"><span class="hl-d"><b>${d.getDate()}</b><small>${MON_S[d.getMonth()]}</small></span><span class="hl-t"><b>${esc(h.name)}</b><small>${esc(DOW_S[d.getDay()])}${h.note ? ' · ' + esc(h.note) : ''}</small></span>${icon('right')}</button>`; }).join('')}</div>`
      : `<div style="margin-top:14px">${empty(`No holidays for ${y}`, 'Add them one by one, or paste the company list in one go.')}</div>`}`;
}

function lookSec() {
  const mode = Theme.choice();
  return `${secHead('Look')}
    <div class="card"><div class="set-row"><div class="tile t-or">${icon(Theme.current() === 'dark' ? 'moon' : 'sun')}</div><div style="flex:1;min-width:0"><h3>Dark or light</h3><p>The sun and moon button at the top switches too.</p></div></div>
      <div class="segs" role="group" aria-label="Look" style="margin-top:14px">${[['dark', 'Dark'], ['light', 'Light'], ['auto', 'Match device']].map(([k, l]) => `<button type="button" data-act="look" data-v="${k}" aria-pressed="${mode === k}">${l}</button>`).join('')}</div></div>`;
}

function backupSec() {
  return `${secHead('Backup')}
    <div class="card"><div class="set-row"><div class="tile t-green">${icon('download')}</div><div><h3>Backup</h3><p>Save a copy of everything to a file, or bring a copy back.</p></div></div>
      <div class="acts"><button type="button" class="btn" data-act="export">${icon('download')}Save a backup</button><label class="btn">${icon('upload')}Restore from file<input type="file" id="imp" accept="application/json,.json" class="vh"></label></div></div>`;
}

function section(k, ctx) {
  switch (k) {
    case 'profile': return profileSec(ctx);
    case 'people': return peopleSec(ctx);
    case 'categories': return catsSec();
    case 'claims': return claimsSec();
    case 'holidays': return holidaysSec(ctx);
    case 'look': return lookSec();
    case 'reminders': return `${secHead('Reminders')}${reminderCard(ctx)}`;
    case 'account': return `${secHead('Account and sync')}${syncCard(ctx)}<div style="margin-top:16px">${installCard()}</div>`;
    case 'backup': return backupSec();
    default: return '';
  }
}

function compSub(today) {
  const late = lateDues(today).length, now = todayDues(today).length;
  if (late) return `${late} late${now ? ` · ${now} due today` : ''}`;
  if (now) return `${now} due today`;
  const next = duesBetween(addDays(today, 1), addDays(today, 60)).find(d => !d.done);
  return next ? `Next: ${next.rule.name}, ${dm(next.date)}` : 'GST, TDS, PF and ESI';
}
function docSub(today) {
  const all = store.list('document');
  if (!all.length) return 'Policies, licences, expiry';
  const due = docsDue(today).length;
  return due ? `${due} ending soon` : `${all.length} kept`;
}

function facSummary(today) {
  const fs = store.list('facility');
  if (!fs.length) return 'Limits & renewals';
  const due = renewalsDue(today).length;
  return due ? `${due} renewal${due > 1 ? 's' : ''} due` : fmtShort(fs.filter(f => !f.is_sublimit).reduce((s, f) => s + (+f.limit || 0), 0));
}

const version = () => `<p class="hint" style="margin:16px 2px 0">Star Desk ${esc(CONFIG.version)}${store.getMeta('lastSyncAt') ? ` · last synced ${esc(ago(store.getMeta('lastSyncAt')))}` : ''} <span class="hide-phone">· Press <span class="kbd">N</span> anywhere to add a task</span></p>`;

export function render(ctx) {
  const keys = SECTIONS.map(s => s[0]);
  let sec = keys.includes(ctx.params[0]) ? ctx.params[0] : null;
  if (ctx.wide) {
    if (!sec) sec = 'profile';
    const nav = `<nav class="setnav" aria-label="Settings sections">${SECTIONS.map(([k, l, ic, tone]) => `<a href="#/more/${k}" ${k === sec ? 'aria-current="page"' : ''}><span class="tile ${tone}">${icon(k === 'look' && Theme.current() === 'dark' ? 'moon' : ic)}</span><span class="sn-t"><b>${esc(l)}</b><small>${esc(secSub(k, ctx))}</small></span></a>`).join('')}</nav>`;
    return `
    ${pageHead({ title: 'Settings', sub: 'People, categories, claims, look and account' })}
    <div class="page"><div class="setw">${nav}<section class="setsec" aria-label="${esc(SECTIONS.find(s => s[0] === sec)[1])}">${section(sec, ctx)}${version()}</section></div></div>`;
  }
  if (sec) {
    return `<div class="page set-phone">
      <a class="back-l" href="#/more">${icon('left')}Settings</a>
      ${section(sec, ctx)}
    </div>`;
  }
  const m = me();
  const info = syncInfo(ctx.sync);
  return `
  ${pageHead({ title: 'More', sub: 'More screens and settings' })}
  <div class="page">
    <div class="card prof"><span class="me-av" aria-hidden="true">${esc(m.name.charAt(0).toUpperCase())}</span><div style="min-width:0"><b>${esc(m.name)}</b><small>${esc(m.title)} · ${esc(m.company)}</small><span class="status-line"><span class="dot ${info.tone}"></span>${esc(info.label)}</span></div></div>
    <div class="mods" style="margin-top:14px">
      <a class="mod" href="#/calendar"><span class="tile t-green">${icon('calendar')}</span>Calendar<small>Holidays, events, due dates</small></a>
      <a class="mod" href="#/facilities"><span class="tile t-rose">${icon('bank')}</span>Finance<small>${esc(facSummary(ctx.today))}</small></a>
      <a class="mod" href="#/loans"><span class="tile t-amber">${icon('trend')}</span>Term loans<small>${esc(store.list('loan').filter(l => !l.closed).length ? store.list('loan').filter(l => !l.closed).length + ' active' : 'Outstanding & EMIs')}</small></a>
      <a class="mod" href="#/claims"><span class="tile t-teal">${icon('receipt')}</span>Visits &amp; claims<small>TE-01 claims</small></a>
      <a class="mod" href="#/facilities/compliance"><span class="tile t-blue">${icon('flag')}</span>Compliance<small>${esc(compSub(ctx.today))}</small></a>
      <a class="mod" href="#/facilities/docs"><span class="tile t-violet">${icon('file')}</span>Documents<small>${esc(docSub(ctx.today))}</small></a>
    </div>
    <h2 class="sec" style="margin:24px 2px 10px">Settings</h2>
    <div class="slist">${SECTIONS.map(([k, l, ic, tone]) => `<a class="srow" href="#/more/${k}"><span class="tile ${tone}">${icon(k === 'look' && Theme.current() === 'dark' ? 'moon' : ic)}</span><span class="sn-t"><b>${esc(l)}</b><small>${esc(secSub(k, ctx))}</small></span>${icon('right')}</a>`).join('')}</div>
    ${version()}
  </div>`;
}

export function mount(el, ctx) {
  if (st.pushOn === null && reminders.pushAvailable()) {
    st.pushOn = false;
    reminders.pushEnabled().then(v => { st.pushOn = v; ctx.render(); }).catch(() => {});
  }
}

function openCatSheet(name) {
  const c = listCats().find(x => x.name === name);
  if (!c) return;
  const u = usage(c.name);
  const html = `
  <form class="tf" novalidate>
    <div class="sh-top" style="margin-bottom:0"><h2>Edit category</h2><button type="button" class="ibtn" data-s="close" aria-label="Close">${icon('x')}</button></div>
    <label class="fl"><span>Name</span><input class="inp" name="name" id="cf-name" value="${esc(c.name)}" autocomplete="off"></label>
    <div class="fl"><span id="cf-cl">Colour</span><div class="swatches" role="radiogroup" aria-labelledby="cf-cl">${COLORS.map(k => { const [bg, fg] = colorPair(k); return `<label title="${CNAME[k]}"><input type="radio" name="color" value="${k}" ${c.color === k ? 'checked' : ''}><span style="background:${bg};border-color:${fg}"><i style="background:${fg}"></i></span><b class="vh">${CNAME[k]}</b></label>`; }).join('')}</div></div>
    ${u.tasks || u.work ? `<div class="note">${icon('info')}<span>Used in ${esc([u.tasks ? plural(u.tasks, 'open task') : '', u.work ? `${u.work} open team work` : ''].filter(Boolean).join(' and '))}. A new name changes them too.</span></div>` : ''}
    <p class="ferr" data-s="err" role="alert" hidden></p>
    <div class="sh-acts">
      <button type="button" class="btn danger" data-s="delete">${icon('trash')}Remove</button>
      <span class="sp"></span>
      <button type="button" class="btn" data-s="close">Cancel</button>
      <button type="submit" class="btn primary">Save</button>
    </div>
  </form>`;
  openSheet(html, {
    label: 'Edit category',
    onMount(el) {
      const form = el.querySelector('form');
      const err = el.querySelector('[data-s="err"]');
      el.querySelector('[data-s="delete"]').addEventListener('click', () => {
        const before = listCats();
        removeCat(c.name);
        closeSheet();
        toast(`${c.name} removed from the list. Tasks keep their category.`, { actionLabel: 'Undo', action: () => saveCats(before), duration: 6000 });
      });
      form.addEventListener('submit', e => {
        e.preventDefault();
        const n = form.elements.name.value.trim();
        if (!n) { err.textContent = 'Type a name.'; err.hidden = false; return; }
        if (n.toLowerCase() !== c.name.toLowerCase() && listCats().some(x => x.name.toLowerCase() === n.toLowerCase())) { err.textContent = 'That category is already in the list.'; err.hidden = false; return; }
        renameCat(c.name, n, (form.querySelector('[name="color"]:checked') || {}).value || c.color);
        closeSheet();
        toast('Category saved');
      });
    }
  });
}

export const actions = {
  look(el) { Theme.set(el.dataset.v); return true; },
  pgroup(el) { st.pgroup = el.dataset.v; return true; },
  addPerson() { openPersonSheet(null, { group: st.pgroup !== 'all' ? st.pgroup : 'team' }); },
  editPerson(el) { openPersonSheet(el.dataset.id, { focus: el.dataset.f === 'email' ? 'email' : null }); },
  newColor() { st.newColor++; return true; },
  editCat(el) { openCatSheet(el.dataset.v); },
  addPlace() { openPlaceSheet(null); },
  editPlace(el) { openPlaceSheet(el.dataset.v); },
  hy(el, e, ctx) { st.hy = (st.hy || +ctx.today.slice(0, 4)) + +el.dataset.n; return true; },
  addHol(el, e, ctx) { const y = st.hy || +ctx.today.slice(0, 4); const t = todayYmd(); openHolidaySheet(null, { date: t.slice(0, 4) === String(y) ? t : `${y}-01-01` }); },
  importHol(el, e, ctx) { openImportSheet(null, st.hy || +ctx.today.slice(0, 4)); },
  editHol(el) { openHolidaySheet(el.dataset.id); },
  async syncNow() { await sync.syncNow(); toast(sync.getState().status === 'synced' ? 'Everything is up to date' : 'Could not sync right now'); },
  async signOut() { await sync.signOut(); toast('Signed out. Your data stays on this device.'); },
  async allowNotif(el, e, ctx) { const p = await reminders.askPermission(); toast(p === 'granted' ? 'Reminders are on' : 'Notifications were not allowed'); ctx.render(); },
  async testNotif() { await reminders.testReminder(); toast('Test reminder sent'); },
  async pushOn(el, e, ctx) {
    st.pushBusy = true; ctx.render();
    try { await reminders.enablePush(sync.client()); st.pushOn = true; toast('Alerts are on for this device, even when the app is closed'); }
    catch (err) { toast(err.message || 'Could not turn on alerts', { duration: 6000 }); }
    st.pushBusy = false; ctx.render();
  },
  async pushOff(el, e, ctx) { await reminders.disablePush(sync.client()); st.pushOn = false; toast('Alerts when closed are off for this device'); ctx.render(); },
  pushTest() {
    reminders.testPushTask();
    sync.syncNow();
    toast('Now close Star Desk fully. A test alert should arrive in 1–2 minutes.', { duration: 8000 });
  },
  async install(el, e, ctx) {
    const p = window.__sdInstall;
    if (!p) return;
    p.prompt();
    await p.userChoice;
    window.__sdInstall = null;
    ctx.render();
  },
  export() {
    const blob = new Blob([store.exportData()], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `stardesk-backup-${todayYmd()}.json`;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
    toast('Backup saved to your downloads');
  }
};

let qTimer = null;
export function onInput(e, ctx) {
  if (e.target.id !== 'pp-q') return;
  st.pq = e.target.value;
  clearTimeout(qTimer);
  qTimer = setTimeout(() => ctx.render(), 120);
}

export function onSubmit(e, ctx) {
  const form = e.target;
  const f = form.elements;
  const kind = form.dataset.form;
  if (kind === 'profile') {
    const name = f.name.value.trim();
    if (!name) { toast('Type your name'); f.name.focus(); return; }
    saveMe({ name, title: f.title.value.trim(), company: f.company.value.trim() });
    toast('Profile saved');
  } else if (kind === 'cat') {
    const name = f.name.value.trim();
    if (!name) { f.name.focus(); return; }
    if (listCats().some(c => c.name.toLowerCase() === name.toLowerCase())) { toast(`${name} is already in the list`); return; }
    addCat(name, COLORS[st.newColor % COLORS.length]);
    st.newColor++;
    f.name.value = '';
    toast(`${name} added`);
  } else if (kind === 'claimcfg') {
    const num = x => { const n = parseFloat(String(x).replace(/[^\d.]/g, '')); return isNaN(n) ? null : n; };
    const car = num(f.car.value), tw = num(f.tw.value);
    const err = form.querySelector('[data-s="cerr"]');
    if (car === null || tw === null) { err.textContent = 'Enter both rates per km.'; err.hidden = false; return; }
    const cfg = getCfg();
    saveCfg({ name: f.name.value.trim() || me().name, dept: f.dept.value.trim(), company: f.company.value.trim() || 'Star Pipes and Fittings', address: f.address.value.trim(), perkm: { ...cfg.perkm, 'Car': car, 'Two Wheeler': tw } });
    toast('Claim details saved');
  }
}

export function onChange(e) {
  if (e.target.id !== 'imp' || !e.target.files || !e.target.files[0]) return;
  const file = e.target.files[0];
  file.text().then(text => {
    try { const n = store.importData(text); toast(`Restored ${n === 1 ? '1 item' : n + ' items'} from the backup`); }
    catch (err) { toast(err.message || 'That file could not be read'); }
  });
  e.target.value = '';
}
