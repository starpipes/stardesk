// Cloud sync with Supabase. Dormant until js/config.js has the project URL and key.
import { CONFIG } from './config.js';
import * as store from './store.js';

const LIB = 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm';
let sb = null;
let user = null;
let status = 'local';
let lastError = '';
const listeners = new Set();
let timer = null;
let running = null;
let again = false;
let channel = null;
let started = false;

export const configured = () => !!(CONFIG.supabaseUrl && CONFIG.supabaseKey);
export const client = () => sb;
export function getState() { return { status, user, lastError, lastSync: store.getMeta('lastSyncAt') }; }
export function onChange(f) { listeners.add(f); }
function setStatus(s, err = '') {
  if (s === status && err === lastError) return;
  status = s; lastError = err;
  listeners.forEach(f => f());
}

export async function init() {
  if (!configured()) { setStatus('local'); return; }
  try {
    const { createClient } = await import(LIB);
    sb = createClient(CONFIG.supabaseUrl, CONFIG.supabaseKey, {
      auth: { persistSession: true, autoRefreshToken: true, storageKey: 'stardesk.auth', detectSessionInUrl: true }
    });
  } catch (e) {
    setStatus('offline', 'Could not reach the sync service. Will try again.');
    setTimeout(init, 30000);
    return;
  }
  const { data } = await sb.auth.getSession();
  user = data.session ? data.session.user : null;
  sb.auth.onAuthStateChange((_event, session) => {
    const was = user && user.id;
    user = session ? session.user : null;
    if (user && user.id !== was) { listen(); syncNow(); }
    if (!user) setStatus('signedout');
    listeners.forEach(f => f());
  });
  if (user) { listen(); syncNow(); } else setStatus('signedout');
  if (!started) {
    started = true;
    window.addEventListener('online', () => syncNow());
    window.addEventListener('offline', () => setStatus('offline'));
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') syncNow(); });
    setInterval(() => syncNow(), 60000);
    store.subscribe(src => { if (src === 'local') schedule(); });
  }
}

function listen() {
  if (!sb) return;
  if (channel) sb.removeChannel(channel);
  channel = sb.channel('records-changes')
    .on('postgres_changes', { event: '*', schema: 'public', table: 'records' }, () => schedule(400))
    .subscribe();
}

export function schedule(ms = 1200) { clearTimeout(timer); timer = setTimeout(syncNow, ms); }

export async function syncNow() {
  if (!sb || !user) return;
  if (running) { again = true; return running; }
  if (!navigator.onLine) { setStatus('offline'); return; }
  setStatus('syncing');
  running = (async () => {
    try {
      // 1. Send changes made on this device.
      const rows = store.dirty().map(store.toRow);
      for (let i = 0; i < rows.length; i += 200) {
        const chunk = rows.slice(i, i + 200);
        const { error } = await sb.from('records').upsert(chunk, { onConflict: 'id' });
        if (error) throw error;
        store.markClean(chunk);
      }
      // 2. Fetch changes made elsewhere (a minute of overlap is harmless).
      const cursor = store.getMeta('cursor') || '1970-01-01T00:00:00.000Z';
      let since = new Date(Date.parse(cursor) - 60000).toISOString();
      let newest = cursor;
      for (let page = 0; page < 100; page++) {
        const { data, error } = await sb.from('records')
          .select('id,kind,data,updated_at,deleted,synced_at')
          .gt('synced_at', since).order('synced_at', { ascending: true }).limit(1000);
        if (error) throw error;
        if (!data || !data.length) break;
        store.applyRemote(data);
        const last = data[data.length - 1].synced_at;
        if (Date.parse(last) > Date.parse(newest)) newest = new Date(Date.parse(last)).toISOString();
        since = last;
        if (data.length < 1000) break;
      }
      store.setMeta('cursor', newest);
      store.setMeta('lastSyncAt', new Date().toISOString());
      setStatus('synced');
    } catch (e) {
      setStatus(navigator.onLine ? 'error' : 'offline', (e && e.message) || String(e));
    } finally {
      running = null;
      if (again) { again = false; schedule(300); }
    }
  })();
  return running;
}

export async function signIn(email, password) {
  const { error } = await sb.auth.signInWithPassword({ email, password });
  if (error) throw error;
}
export async function signUp(email, password) {
  const { data, error } = await sb.auth.signUp({ email, password, options: { emailRedirectTo: location.origin + location.pathname } });
  if (error) throw error;
  return data;
}
export async function signOut() { if (sb) await sb.auth.signOut(); }
