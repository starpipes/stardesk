// More / Settings: sync, reminders, install, backup.
import * as store from '../store.js';
import * as sync from '../sync.js';
import * as reminders from '../reminders.js';
import { CONFIG } from '../config.js';
import { esc, icon, toast } from '../ui.js';
import { todayYmd, ago } from '../dates.js';
import { pageHead, syncInfo } from '../components.js';
import { listPeople, openPeopleManager } from '../people.js';
import { fmtShort } from '../money.js';
import { renewalsDue } from './facilities.js';
import * as Theme from '../theme.js';

const st = { mode: 'signin', busy: false, pushOn: null };
const standalone = () => window.matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;

function syncCard(ctx) {
  const s = ctx.sync;
  const info = syncInfo(s);
  if (!sync.configured()) {
    return `<div class="card"><div class="set-row"><div class="tile t-slate">${icon('device')}</div><div><h3>Saved on this device</h3><p>Your tasks are kept safely on this device. Sync between your phone and laptop gets switched on during setup, with a free Supabase account.</p></div></div></div>`;
  }
  if (!s.user) {
    const up = st.mode === 'signup';
    return `<div class="card"><div class="set-row"><div class="tile t-blue">${icon('lock')}</div><div><h3>${up ? 'Create your account' : 'Sign in to sync'}</h3><p>${up ? 'Do this once. Then sign in with the same email and password on your other device.' : 'Use the same email and password on your phone and laptop.'}</p></div></div>
      <form class="signin" data-form="auth" autocomplete="on">
        <label class="fl"><span>Email</span><input class="inp" type="email" name="email" id="au-email" data-keep autocomplete="username" required></label>
        <label class="fl"><span>Password</span><input class="inp" type="password" name="password" id="au-pass" data-keep autocomplete="${up ? 'new-password' : 'current-password'}" minlength="8" required></label>
        ${s.lastError && s.status === 'error' ? `<p class="ferr">${esc(s.lastError)}</p>` : ''}
        <div class="acts" style="margin-top:4px"><button type="submit" class="btn primary" ${st.busy ? 'disabled' : ''}>${up ? 'Create account' : 'Sign in'}</button><button type="button" class="btn ghost" data-act="authMode">${up ? 'I already have an account' : 'Create an account'}</button></div>
      </form></div>`;
  }
  return `<div class="card"><div class="set-row"><div class="tile ${info.tone === 'ok' ? 't-green' : 't-amber'}">${icon(info.icon)}</div><div style="min-width:0"><h3>Sync is on</h3><p>Signed in as ${esc(s.user.email || '')}</p><span class="status-line"><span class="dot ${info.tone}"></span>${esc(info.label)}</span></div></div>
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
  } else if (reminders.pushAvailable() && !ctx.sync.user) {
    push = `<div class="note">${icon('info')}<span>Sign in to sync (above) to get alerts even when the app is closed.</span></div>`;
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

function facSummary(today) {
  const fs = store.list('facility');
  if (!fs.length) return 'Limits & renewals';
  const due = renewalsDue(today).length;
  return due ? `${due} renewal${due > 1 ? 's' : ''} due` : fmtShort(fs.filter(f => !f.is_sublimit).reduce((s, f) => s + (+f.limit || 0), 0));
}
function loanSummary() {
  const ls = store.list('loan').filter(l => !l.closed);
  if (!ls.length) return 'Outstanding & EMIs';
  return `${ls.length} active`;
}

export function render(ctx) {
  const info = syncInfo(ctx.sync);
  const people = listPeople();
  const mode = Theme.choice();
  return `
  ${pageHead({ title: ctx.wide ? 'Settings' : 'More', sub: ctx.wide ? 'Look, sync, reminders, install and backup' : 'More screens and settings' })}
  <div class="page">
    <div class="set">
      <div class="card prof wide"><span class="me-av" aria-hidden="true">${esc(CONFIG.userName.charAt(0))}</span><div style="min-width:0"><b>${esc(CONFIG.userName)}</b><small>${esc(CONFIG.userTitle)} · Star Pipes and Fittings</small><span class="status-line" style="margin-top:4px"><span class="dot ${info.tone}"></span>${esc(info.label)}</span></div></div>
      <div class="hide-desk wide">
        <div class="mods">
          <a class="mod" href="#/calendar"><span class="tile t-green">${icon('calendar')}</span>Calendar<small>Holidays, events, due dates</small></a>
          <a class="mod" href="#/facilities"><span class="tile t-rose">${icon('bank')}</span>Facilities<small>${esc(facSummary(ctx.today))}</small></a>
          <a class="mod" href="#/loans"><span class="tile t-amber">${icon('trend')}</span>Term loans<small>${esc(loanSummary())}</small></a>
          <a class="mod" href="#/claims"><span class="tile t-teal">${icon('receipt')}</span>Visits &amp; claims<small>TE-01 claims</small></a>
        </div>
      </div>
      <div class="card"><div class="set-row"><div class="tile t-or">${icon(Theme.current() === 'dark' ? 'moon' : 'sun')}</div><div style="flex:1;min-width:0"><h3>Look</h3><p>Dark or light. The sun and moon button at the top switches too.</p></div></div>
        <div class="segs" role="group" aria-label="Look" style="margin-top:14px">${[['dark', 'Dark'], ['light', 'Light'], ['auto', 'Match device']].map(([k, l]) => `<button type="button" data-act="look" data-v="${k}" aria-pressed="${mode === k}">${l}</button>`).join('')}</div></div>
      <div class="card"><div class="set-row"><div class="tile t-violet">${icon('user')}</div><div style="flex:1;min-width:0"><h3>People</h3><p>${people.length ? `${people.length === 1 ? '1 person' : people.length + ' people'}: your team, management and auditors.` : 'Add your team, management and auditors once; they are used in Team work and Points.'}</p></div></div>
        <div class="acts"><button type="button" class="btn" data-act="people">${icon('team')}Manage people</button></div></div>
      ${syncCard(ctx)}
      ${reminderCard(ctx)}
      ${installCard()}
      <div class="card"><div class="set-row"><div class="tile t-violet">${icon('download')}</div><div><h3>Backup</h3><p>Save a copy of everything to a file, or bring a copy back.</p></div></div>
        <div class="acts"><button type="button" class="btn" data-act="export">${icon('download')}Save a backup</button><label class="btn">${icon('upload')}Restore from file<input type="file" id="imp" accept="application/json,.json" class="vh"></label></div></div>
      <p class="hint" style="margin:4px 2px 0">Star Desk ${esc(CONFIG.version)}${store.getMeta('lastSyncAt') ? ` · last synced ${esc(ago(store.getMeta('lastSyncAt')))}` : ''} <span class="hide-phone">· Press <span class="kbd">N</span> anywhere to add a task</span></p>
    </div>
  </div>`;
}

export function mount(el, ctx) {
  if (st.pushOn === null && reminders.pushAvailable()) {
    st.pushOn = false;
    reminders.pushEnabled().then(v => { st.pushOn = v; ctx.render(); }).catch(() => {});
  }
}

export const actions = {
  look(el) { Theme.set(el.dataset.v); return true; },
  people() { openPeopleManager(); },
  authMode() { st.mode = st.mode === 'signin' ? 'signup' : 'signin'; return true; },
  async syncNow() { await sync.syncNow(); toast(sync.getState().status === 'synced' ? 'Everything is up to date' : 'Could not sync right now'); },
  async signOut() { await sync.signOut(); toast('Signed out. Your tasks stay on this device.'); },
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

export async function onSubmit(e, ctx) {
  if (e.target.dataset.form !== 'auth') return;
  const fd = new FormData(e.target);
  const email = String(fd.get('email') || '').trim();
  const password = String(fd.get('password') || '');
  if (!email || password.length < 8) { toast('Enter your email and a password of at least 8 characters'); return; }
  st.busy = true; ctx.render();
  try {
    if (st.mode === 'signup') {
      const res = await sync.signUp(email, password);
      st.mode = 'signin';
      toast(res && res.session ? 'Account created. Sync is on.' : 'Account created. Open the email from Supabase to confirm it, then sign in.', { duration: 8000 });
    } else {
      await sync.signIn(email, password);
      toast('Signed in. Syncing your tasks…');
    }
  } catch (err) {
    toast(err.message || 'Could not sign in', { duration: 6000 });
  } finally { st.busy = false; ctx.render(); }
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
