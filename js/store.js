// Local-first data store. Everything is saved on this device first; sync.js copies
// changes to the cloud. Each record: { id, kind, ...fields, created_at, updated_at, deleted }.
const KEY = 'stardesk.data.v1';
let db = { records: {}, meta: {} };
const subs = new Set();
let timer = null;

export function uuid() {
  if (crypto.randomUUID) return crypto.randomUUID();
  const b = crypto.getRandomValues(new Uint8Array(16));
  b[6] = (b[6] & 15) | 64; b[8] = (b[8] & 63) | 128;
  const h = [...b].map(x => x.toString(16).padStart(2, '0')).join('');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}
// The same id from the same key on every device, so the phone and the laptop share one record.
// prefix: 8 hex characters.
function h32(s, seed) {
  let h = seed >>> 0;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619) >>> 0; }
  return h.toString(16).padStart(8, '0');
}
export function stableId(prefix, key) {
  const x = h32(key, 2166136261) + h32(key, 0x9747b28c) + h32(key, 0x5bd1e995);
  return `${prefix}-${x.slice(0, 4)}-4${x.slice(4, 7)}-8${x.slice(7, 10)}-${x.slice(10, 22)}`;
}
const stamp = () => new Date().toISOString();

export function load() {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) { const v = JSON.parse(raw); if (v && v.records) db = v; }
  } catch (e) { console.warn('Could not read saved data', e); }
  db.meta = db.meta || {};
}
export function flush() {
  clearTimeout(timer); timer = null;
  try { localStorage.setItem(KEY, JSON.stringify(db)); } catch (e) { console.error('Could not save data', e); }
}
function persist() { if (!timer) timer = setTimeout(flush, 150); }
function emit(src) { for (const f of subs) { try { f(src); } catch (e) { console.error(e); } } }
export function subscribe(f) { subs.add(f); return () => subs.delete(f); }

export const list = kind => Object.values(db.records).filter(r => r.kind === kind && !r.deleted);
export function get(id) { const r = db.records[id]; return r && !r.deleted ? r : null; }
// true even for a deleted record: used so a removed starter record is not added back
export const has = id => !!db.records[id];
export const snapshot = id => (db.records[id] ? JSON.parse(JSON.stringify(db.records[id])) : null);

export function create(kind, fields, opts = {}) {
  const t = stamp();
  const r = { ...fields, id: opts.id || uuid(), kind, created_at: t, updated_at: opts.updated_at || t, deleted: false, _dirty: opts.dirty !== false };
  db.records[r.id] = r;
  persist();
  if (!opts.silent) emit('local');
  return r;
}
export function update(id, patch) {
  const r = db.records[id];
  if (!r) return null;
  Object.assign(r, patch, { updated_at: stamp(), _dirty: true });
  persist(); emit('local');
  return r;
}
export const remove = id => update(id, { deleted: true });
export function restore(snap) {
  if (!snap) return;
  db.records[snap.id] = { ...snap, updated_at: stamp(), _dirty: true };
  persist(); emit('local');
}

export const getMeta = k => db.meta[k];
export function setMeta(k, v) { db.meta[k] = v; persist(); }

// ---------- used by sync ----------
export const dirty = () => Object.values(db.records).filter(r => r._dirty);
export function toRow(r) {
  const { id, kind, updated_at, deleted, _dirty, ...data } = r;
  return { id, kind, data, updated_at, deleted: !!deleted };
}
export function markClean(rows) {
  for (const row of rows) { const r = db.records[row.id]; if (r && r.updated_at === row.updated_at) r._dirty = false; }
  persist();
}
// Newest edit wins, record by record.
export function applyRemote(rows) {
  let changed = false;
  for (const row of rows) {
    const local = db.records[row.id];
    const rt = Date.parse(row.updated_at);
    const lt = local ? Date.parse(local.updated_at) : -Infinity;
    if (rt > lt || (rt === lt && local && local._dirty)) {
      db.records[row.id] = { ...row.data, id: row.id, kind: row.kind, updated_at: new Date(rt).toISOString(), deleted: !!row.deleted, _dirty: false };
      changed = true;
    } else if (rt < lt && local && !local._dirty) {
      local._dirty = true;
    }
  }
  if (changed) { persist(); emit('remote'); }
  return changed;
}

// ---------- backup ----------
export function exportData() {
  // the email connection holds a private key, so it stays out of the file
  const records = Object.values(db.records).filter(r => r.kind !== 'mailcfg').map(({ _dirty, ...r }) => r);
  return JSON.stringify({ app: 'stardesk', version: 1, exported_at: stamp(), records }, null, 2);
}
export function importData(text) {
  const v = JSON.parse(text);
  if (!v || v.app !== 'stardesk' || !Array.isArray(v.records)) throw new Error('This is not a Star Desk backup file.');
  let n = 0;
  for (const r of v.records) {
    if (!r || !r.id || !r.kind) continue;
    const local = db.records[r.id];
    if (!local || Date.parse(r.updated_at) > Date.parse(local.updated_at)) { db.records[r.id] = { ...r, _dirty: true }; n++; }
  }
  persist(); emit('local');
  return n;
}
