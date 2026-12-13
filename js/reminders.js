// Reminders: shown by this device while the app is open or recently used,
// and sent by the server (push) when the app is closed, once alerts are on for the device.
import * as store from './store.js';
import { toast } from './ui.js';
import { fmtTime } from './dates.js';
import { setDone, snooze } from './tasks.js';
import { client, getState } from './sync.js';

const FIRED = 'stardesk.fired';
let fired = {};
try { fired = JSON.parse(localStorage.getItem(FIRED) || '{}'); } catch { fired = {}; }
const saveFired = () => { try { localStorage.setItem(FIRED, JSON.stringify(fired)); } catch { /* ignore */ } };

export const supported = () => 'Notification' in window;
export const permission = () => (supported() ? Notification.permission : 'unsupported');
export async function askPermission() {
  if (!supported()) return 'unsupported';
  if (Notification.permission !== 'default') return Notification.permission;
  try { return await Notification.requestPermission(); } catch { return Notification.permission; }
}
// Ask once, the first time a reminder is set.
export function maybeAsk() {
  if (permission() === 'default' && !store.getMeta('askedNotify')) { store.setMeta('askedNotify', true); askPermission(); }
}

let onFire = null;
export function start(handler) {
  onFire = handler;
  check();
  setInterval(check, 15000);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') check(); });
  store.subscribe(() => setTimeout(check, 50));
}

function check() {
  const now = Date.now();
  let changed = false;
  for (const t of [...store.list('task'), ...store.list('event')]) {
    if (t.done || !t.remind_at) continue;
    const at = Date.parse(t.remind_at);
    if (!(at <= now) || at < now - 86400000) continue;
    if (fired[t.id] === t.remind_at) continue;
    fired[t.id] = t.remind_at;
    changed = true;
    show(t);
  }
  if (changed) saveFired();
}

async function show(t) {
  const isEvent = t.kind === 'event';
  const visible = document.visibilityState === 'visible';
  const body = (isEvent
    ? [t.time ? fmtTime(t.time) : 'Today', t.place || '', (t.notes || '').split('\n')[0]]
    : [t.due_time ? fmtTime(t.due_time) : '', t.category || '', (t.notes || '').split('\n')[0]]
  ).filter(Boolean).join(' · ') || 'Star Desk reminder';
  // Seen in the open app: tell the server, so no device gets it again.
  if (visible) { const sb = client(); if (sb && getState().user) sb.rpc('reminder_seen', { p_id: t.id, p_at: t.remind_at }).then(() => {}, () => {}); }
  // In the background with server alerts on: leave it to the server, so it is not shown twice.
  const leaveToServer = !visible && pushOnHere();
  if (permission() === 'granted' && !leaveToServer) {
    try {
      const reg = navigator.serviceWorker ? await navigator.serviceWorker.getRegistration() : null;
      if (reg && (await reg.getNotifications({ tag: t.id })).length) { /* already on screen */ }
      else if (reg) {
        await reg.showNotification(t.title, {
          body, tag: t.id, renotify: true, icon: 'icons/icon-192.png', badge: 'icons/badge-96.png', data: { id: t.id },
          actions: isEvent ? [] : [{ action: 'done', title: 'Done' }, { action: 'later', title: 'In 1 hour' }]
        });
      } else new Notification(t.title, { body, tag: t.id, icon: 'icons/icon-192.png' });
    } catch (e) { console.warn('Could not show reminder', e); }
  }
  if (document.visibilityState === 'visible' && onFire) onFire(t);
}

export async function testReminder() {
  const p = await askPermission();
  if (p !== 'granted') return p;
  const reg = navigator.serviceWorker ? await navigator.serviceWorker.getRegistration() : null;
  const opts = { body: 'This is how a reminder will look.', tag: 'stardesk-test', icon: 'icons/icon-192.png', badge: 'icons/badge-96.png' };
  if (reg) await reg.showNotification('Star Desk reminders are on', opts);
  else new Notification('Star Desk reminders are on', opts);
  return p;
}

// Buttons on a notification: Done / In 1 hour. Returns 'open' for a plain tap.
export function handleAction(action, id) {
  const t = store.get(id);
  if (!t) return null;
  if (t.kind !== 'task') return 'open';
  if (action === 'done') { if (!t.done) setDone(id, true); toast(`Marked as done · ${t.title}`); return null; }
  if (action === 'later') { snooze(id, new Date(Date.now() + 3600000)); toast('Reminder moved to 1 hour from now'); return null; }
  return 'open';
}

// ---------- alerts while the app is closed (sent by Supabase) ----------
// The server keeps its own alert keys; the app only fetches the public one.
const PUSH = 'stardesk.push';
const pushOnHere = () => localStorage.getItem(PUSH) === '1';
export const pushAvailable = () => 'PushManager' in window && 'serviceWorker' in navigator && 'Notification' in window;
export async function pushEnabled() {
  if (!pushAvailable()) return false;
  const reg = await navigator.serviceWorker.getRegistration();
  const on = !!(reg && await reg.pushManager.getSubscription());
  if (on) localStorage.setItem(PUSH, '1'); else localStorage.removeItem(PUSH);
  return on;
}
function keyBytes(s) {
  const raw = atob((s + '='.repeat((4 - s.length % 4) % 4)).replace(/-/g, '+').replace(/_/g, '/'));
  return Uint8Array.from(raw, c => c.charCodeAt(0));
}
const b64u = buf => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
export async function enablePush(sb) {
  if (!sb) throw new Error('Sign in first, so alerts can reach this device.');
  if (await askPermission() !== 'granted') throw new Error('Notifications are blocked. Allow them for Star Desk in the phone or browser settings first.');
  const { data: key, error: keyErr } = await sb.rpc('vapid_public_key');
  if (keyErr) throw new Error('Could not reach the server. Check the internet connection and try again.');
  if (!key) throw new Error('Alerts are still being set up on the server. Try again in a minute.');
  const reg = await navigator.serviceWorker.ready;
  let sub = await reg.pushManager.getSubscription();
  // A subscription made with an older key cannot receive alerts, so renew it.
  if (sub && sub.options && sub.options.applicationServerKey && b64u(sub.options.applicationServerKey) !== key) { await sub.unsubscribe(); sub = null; }
  if (!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(key) });
  const { error } = await sb.from('push_subscriptions').upsert({ endpoint: sub.endpoint, subscription: sub.toJSON(), device: navigator.userAgent.slice(0, 120) });
  if (error) throw new Error('Could not save this device for alerts. Try again.');
  localStorage.setItem(PUSH, '1');
}
export async function disablePush(sb) {
  localStorage.removeItem(PUSH);
  const reg = await navigator.serviceWorker.getRegistration();
  const sub = reg && await reg.pushManager.getSubscription();
  if (!sub) return;
  if (sb) await sb.from('push_subscriptions').delete().eq('endpoint', sub.endpoint);
  await sub.unsubscribe();
}
// A test: a task that reminds in one minute, for checking alerts with the app closed.
export function testPushTask() {
  const at = new Date(Date.now() + 60000);
  const hm = `${String(at.getHours()).padStart(2, '0')}:${String(at.getMinutes()).padStart(2, '0')}`;
  const d = `${at.getFullYear()}-${String(at.getMonth() + 1).padStart(2, '0')}-${String(at.getDate()).padStart(2, '0')}`;
  return store.create('task', {
    title: 'Test alert: Star Desk reminders work', notes: 'You can delete this task.', category: '', priority: null,
    due_date: d, due_time: hm, repeat: 'none', remind: 'custom', remind_at: at.toISOString(), done: false
  });
}
