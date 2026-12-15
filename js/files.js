// Documents (sanction letters etc.) kept in your private Supabase storage.
// A record keeps documents: [{ path, name, size, type, added_at }].
// Files sit under <your user id>/<kind>/<record id>/, which only you can read.
import * as store from './store.js';
import * as sync from './sync.js';
import { esc, icon, toast } from './ui.js';
import { fmtDate, ymd } from './dates.js';

const BUCKET = 'docs';
export const MAX_MB = 20;

export const canAttach = () => !!(sync.client() && sync.getState().user);
export function whyNot() {
  if (!sync.configured()) return 'Documents need cloud sync, which is not set up.';
  if (!sync.getState().user) return 'Sign in (Settings) to attach documents.';
  if (!navigator.onLine) return 'You are offline. Documents can be attached when you are back online.';
  return '';
}

export function fmtSize(b) {
  if (!b && b !== 0) return '';
  if (b < 1024) return `${b} B`;
  if (b < 1048576) return `${Math.round(b / 1024)} KB`;
  return `${(b / 1048576).toFixed(1)} MB`;
}
const safeName = n => String(n || 'file').normalize('NFKD').replace(/[^\w.\- ]+/g, '').replace(/\s+/g, '_').slice(-80) || 'file';

export async function upload(rec, file) {
  const sb = sync.client();
  const user = sync.getState().user;
  if (!sb || !user) throw new Error(whyNot() || 'Sign in to attach documents.');
  if (file.size > MAX_MB * 1048576) throw new Error(`That file is ${fmtSize(file.size)}. The limit is ${MAX_MB} MB.`);
  const path = `${user.id}/${rec.kind}/${rec.id}/${Date.now()}-${safeName(file.name)}`;
  const { error } = await sb.storage.from(BUCKET).upload(path, file, { contentType: file.type || 'application/octet-stream', upsert: false });
  if (error) throw new Error(error.message || 'Upload failed');
  return { path, name: file.name, size: file.size, type: file.type || '', added_at: new Date().toISOString() };
}

// Add picked files to a record, one by one, keeping what succeeded.
export async function attach(recId, files) {
  let ok = 0;
  for (const f of files) {
    const rec = store.get(recId);
    if (!rec) break;
    toast(`Uploading ${f.name}…`, { duration: 60000 });
    try {
      const doc = await upload(rec, f);
      const cur = store.get(recId);
      store.update(recId, { documents: [...((cur && cur.documents) || []), doc] });
      ok++;
    } catch (e) {
      toast(e.message || 'Upload failed', { duration: 6000 });
      return ok;
    }
  }
  if (ok) toast(ok === 1 ? 'Document attached' : `${ok} documents attached`);
  return ok;
}

export async function open(doc) {
  const sb = sync.client();
  if (!sb || !sync.getState().user) { toast(whyNot() || 'Sign in to open documents'); return; }
  // open the window during the click, so it is not blocked, then point it at the file
  const w = window.open('', '_blank');
  try {
    const { data, error } = await sb.storage.from(BUCKET).createSignedUrl(doc.path, 600);
    if (error) throw error;
    if (w) w.location.href = data.signedUrl;
    else toast(doc.name, { actions: [{ label: 'Open', fn: () => window.open(data.signedUrl, '_blank') }], duration: 15000 });
  } catch (e) {
    if (w) w.close();
    toast('Could not open the document. Check you are online.', { duration: 6000 });
  }
}

export async function detach(recId, path) {
  const rec = store.get(recId);
  if (!rec) return;
  const snap = store.snapshot(recId);
  store.update(recId, { documents: (rec.documents || []).filter(d => d.path !== path) });
  let removed = false;
  const finish = async () => {
    if (removed) return;
    removed = true;
    const sb = sync.client();
    if (sb) await sb.storage.from(BUCKET).remove([path]).catch(() => {});
  };
  const t = setTimeout(finish, 6500);
  toast('Document removed', { actionLabel: 'Undo', action: () => { clearTimeout(t); removed = true; store.restore(snap); }, duration: 6000 });
}

// Removes every file of a record from storage (used when a record is deleted for good).
export async function purge(rec) {
  const sb = sync.client();
  const paths = (rec.documents || []).map(d => d.path);
  if (sb && paths.length) await sb.storage.from(BUCKET).remove(paths).catch(() => {});
}

const ext = n => (String(n).match(/\.([a-z0-9]{1,5})$/i) || [, ''])[1].toUpperCase();

// The documents block inside a detail sheet. Buttons use data-s="doc-open|doc-del|doc-add".
export function docsHTML(rec, { title = 'Documents', hint = 'No documents yet. Attach the sanction letter, renewal letter or any other paper.' } = {}) {
  const docs = rec.documents || [];
  const why = whyNot();
  return `<div class="docs">
    <div class="docs-h"><b>${esc(title)}</b><span>${docs.length ? docs.length : ''}</span></div>
    ${docs.length ? `<div class="doc-list">${docs.map(d => `<div class="doc"><button type="button" class="doc-open" data-s="doc-open" data-path="${esc(d.path)}"><span class="doc-ic">${esc(ext(d.name) || 'FILE')}</span><span class="doc-tx"><b>${esc(d.name)}</b><small>${esc([fmtSize(d.size), d.added_at ? 'added ' + fmtDate(ymd(new Date(d.added_at))) : ''].filter(Boolean).join(' · '))}</small></span></button><button type="button" class="ibtn" data-s="doc-del" data-path="${esc(d.path)}" aria-label="Remove ${esc(d.name)}" title="Remove">${icon('trash')}</button></div>`).join('')}</div>`
      : `<p class="hint" style="margin:6px 0 0">${esc(hint)}</p>`}
    ${why ? `<div class="note">${icon('info')}<span>${esc(why)}</span></div>`
      : `<label class="btn sm doc-add">${icon('clip')}Attach document<input type="file" class="vh" data-s="doc-add" multiple accept=".pdf,.jpg,.jpeg,.png,.webp,.heic,.doc,.docx,.xls,.xlsx,.csv,.txt"></label>`}
  </div>`;
}

// Wires the block's buttons. refresh() redraws the sheet after a change.
export function mountDocs(el, recId, refresh) {
  el.querySelectorAll('[data-s="doc-open"]').forEach(b => b.addEventListener('click', () => {
    const rec = store.get(recId);
    const d = rec && (rec.documents || []).find(x => x.path === b.dataset.path);
    if (d) open(d);
  }));
  el.querySelectorAll('[data-s="doc-del"]').forEach(b => b.addEventListener('click', () => { detach(recId, b.dataset.path); refresh(); }));
  const inp = el.querySelector('[data-s="doc-add"]');
  if (inp) inp.addEventListener('change', async () => {
    const files = [...(inp.files || [])];
    inp.value = '';
    if (!files.length) return;
    const lbl = inp.closest('label');
    if (lbl) lbl.classList.add('busy');
    inp.disabled = true;
    await attach(recId, files);
    refresh();
  });
}
