// Star Desk: sends alerts for reminders that are due, so they arrive while the app is closed.
// Supabase Cron calls this every minute (see schema.sql, section 8).
// Nothing to paste: on its first run it makes its own alert keys and keeps them in the
// project's encrypted Vault. It reaches the database through the built-in SUPABASE_DB_URL.
import postgres from 'npm:postgres@3.4.5';

const SUBJECT = 'https://starpipes.github.io/stardesk/';
const sql = postgres(Deno.env.get('SUPABASE_DB_URL')!, { prepare: false, max: 2, idle_timeout: 20 });
const enc = new TextEncoder();

// ---------- small helpers ----------
const b64u = (b: ArrayBuffer | Uint8Array) => {
  const u = b instanceof Uint8Array ? b : new Uint8Array(b);
  let s = '';
  for (const c of u) s += String.fromCharCode(c);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
};
const unb64u = (s: string) =>
  Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (s.length % 4)) % 4)), c => c.charCodeAt(0));
const concat = (...parts: Uint8Array[]) => {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let i = 0;
  for (const p of parts) { out.set(p, i); i += p.length; }
  return out;
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

const fmtTime = (hm?: string) => {
  if (!hm) return '';
  const [h, m] = hm.split(':').map(Number);
  return `${h % 12 || 12}:${String(m).padStart(2, '0')} ${h >= 12 ? 'PM' : 'AM'}`;
};
// The same second line the app shows for a reminder.
function bodyOf(kind: string, d: Record<string, unknown>) {
  const note = String(d.notes || '').split('\n')[0];
  const parts = kind === 'event'
    ? [d.time ? fmtTime(String(d.time)) : 'Today', d.place, note]
    : [fmtTime(d.due_time as string), d.category, note];
  return parts.filter(Boolean).join(' · ') || 'Star Desk reminder';
}

// ---------- keys, kept in Vault ----------
type Cfg = { pub?: string; priv?: string; cron?: string };
async function readCfg(): Promise<Cfg> {
  const rows = await sql`select name, decrypted_secret from vault.decrypted_secrets
    where name in ('stardesk_vapid_public', 'stardesk_vapid_private', 'stardesk_cron_secret')`;
  const m = Object.fromEntries(rows.map(r => [r.name, r.decrypted_secret]));
  return { pub: m.stardesk_vapid_public, priv: m.stardesk_vapid_private, cron: m.stardesk_cron_secret };
}
async function makeKeys() {
  const pair = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
  const pub = b64u(await crypto.subtle.exportKey('raw', pair.publicKey));
  const priv = JSON.stringify(await crypto.subtle.exportKey('jwk', pair.privateKey));
  await sql.begin(async tx => {
    await tx`select pg_advisory_xact_lock(4711)`;
    const [have] = await tx`select 1 from vault.secrets where name = 'stardesk_vapid_public'`;
    if (have) return;
    await tx`select vault.create_secret(${priv}, 'stardesk_vapid_private', 'Star Desk: private alert key')`;
    await tx`select vault.create_secret(${pub}, 'stardesk_vapid_public', 'Star Desk: public alert key')`;
  });
}

// ---------- Web Push (RFC 8291 encryption, RFC 8292 VAPID) ----------
async function hkdf(salt: Uint8Array, ikm: Uint8Array, info: Uint8Array, bytes: number) {
  const key = await crypto.subtle.importKey('raw', ikm, 'HKDF', false, ['deriveBits']);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt, info }, key, bytes * 8));
}
export async function encrypt(keys: { p256dh: string; auth: string }, text: string) {
  const uaPub = unb64u(keys.p256dh);
  const authSecret = unb64u(keys.auth);
  const ua = await crypto.subtle.importKey('raw', uaPub, { name: 'ECDH', namedCurve: 'P-256' }, false, []);
  const mine = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']);
  const asPub = new Uint8Array(await crypto.subtle.exportKey('raw', mine.publicKey));
  const shared = new Uint8Array(await crypto.subtle.deriveBits({ name: 'ECDH', public: ua }, mine.privateKey, 256));
  const ikm = await hkdf(authSecret, shared, concat(enc.encode('WebPush: info\x00'), uaPub, asPub), 32);
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const cek = await hkdf(salt, ikm, enc.encode('Content-Encoding: aes128gcm\x00'), 16);
  const nonce = await hkdf(salt, ikm, enc.encode('Content-Encoding: nonce\x00'), 12);
  const aes = await crypto.subtle.importKey('raw', cek, 'AES-GCM', false, ['encrypt']);
  const sealed = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv: nonce }, aes, concat(enc.encode(text), new Uint8Array([2]))));
  const head = new Uint8Array(21);
  head.set(salt, 0);
  new DataView(head.buffer).setUint32(16, 4096);
  head[20] = asPub.length;
  return concat(head, asPub, sealed);
}
async function vapid(endpoint: string, pub: string, signKey: CryptoKey) {
  const head = b64u(enc.encode(JSON.stringify({ typ: 'JWT', alg: 'ES256' })));
  const claims = b64u(enc.encode(JSON.stringify({ aud: new URL(endpoint).origin, exp: Math.floor(Date.now() / 1000) + 12 * 3600, sub: SUBJECT })));
  const sig = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, signKey, enc.encode(`${head}.${claims}`));
  return `vapid t=${head}.${claims}.${b64u(sig)}, k=${pub}`;
}

// ---------- the job ----------
Deno.serve(async req => {
  try {
    let cfg = await readCfg();
    if (!cfg.cron || req.headers.get('x-cron-secret') !== cfg.cron) return json({ error: 'not allowed' }, 401);
    if (!cfg.pub || !cfg.priv) { await makeKeys(); cfg = await readCfg(); }
    const signKey = await crypto.subtle.importKey('jwk', JSON.parse(cfg.priv!), { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']);

    const due = await sql`select * from public.due_reminders()`;
    const subsOf = new Map<string, { endpoint: string; subscription: { endpoint: string; keys: { p256dh: string; auth: string } } }[]>();
    const auths = new Map<string, string>();
    let sent = 0, failed = 0;
    for (const r of due) {
      if (!subsOf.has(r.user_id)) {
        subsOf.set(r.user_id, await sql`select endpoint, subscription from public.push_subscriptions where user_id = ${r.user_id}`);
      }
      const payload = JSON.stringify({ id: r.id, kind: r.kind, title: r.title || 'Reminder', body: bodyOf(r.kind, r.data || {}) });
      for (const s of subsOf.get(r.user_id)!) {
        try {
          const aud = new URL(s.endpoint).origin;
          if (!auths.has(aud)) auths.set(aud, await vapid(s.endpoint, cfg.pub!, signKey));
          const res = await fetch(s.endpoint, {
            method: 'POST',
            headers: { Authorization: auths.get(aud)!, 'Content-Encoding': 'aes128gcm', 'Content-Type': 'application/octet-stream', TTL: '3600', Urgency: 'high' },
            body: await encrypt(s.subscription.keys, payload)
          });
          if (res.ok) sent++;
          else {
            failed++;
            if (res.status === 404 || res.status === 410) await sql`delete from public.push_subscriptions where endpoint = ${s.endpoint}`;
            else console.warn('push refused', res.status, (await res.text()).slice(0, 300));
          }
        } catch (e) { failed++; console.warn('push error', String(e)); }
      }
      await sql`insert into public.reminder_log (record_id, remind_at) values (${r.id}, ${r.remind_at}) on conflict do nothing`;
    }
    return json({ due: due.length, sent, failed, ready: true });
  } catch (e) {
    console.error(e);
    return json({ error: String((e as Error)?.message || e) }, 500);
  }
});
