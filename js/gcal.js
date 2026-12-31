// Google Calendar, one way: the events of the user's main work calendar, read through the same
// small script that sends the work lists (see worklist.js). Star Desk never changes them.
// They are kept on this device only: not in the cloud copy, and not in backup files.
import { todayYmd, ymd, hmOf, addDays, addMonths, diffDays, fmtTime } from './dates.js';
import { mailCfg, mailReady, callScript } from './worklist.js';

const KEY = 'stardesk.gcal.v1';
const FRESH = 5 * 60000; // no more than one look every 5 minutes, unless asked
let cache = null, busy = null;
const subs = new Set();

export const onChange = f => { subs.add(f); return () => subs.delete(f); };
const emit = () => { for (const f of subs) { try { f(); } catch (e) { console.error(e); } } };

export function load() {
  try { const v = JSON.parse(localStorage.getItem(KEY)); if (v && v.url && Array.isArray(v.events)) cache = v; } catch { /* no saved copy */ }
}
function save() {
  try { if (cache) localStorage.setItem(KEY, JSON.stringify(cache)); else localStorage.removeItem(KEY); }
  catch (e) { console.warn('Could not keep the Google events on this device', e); }
}
// only the copy that belongs to the script connected now
const data = () => (mailReady() && cache && cache.url === mailCfg().url ? cache : null);

export const isOn = () => mailReady();
export function info() {
  const d = data();
  return { on: isOn(), busy: !!busy, at: d ? d.at : null, error: d ? d.error : null, min: d ? d.min : null, max: d ? d.max : null, n: d ? d.events.length : 0 };
}

// ---------- reading ----------
const text = (v, n) => { const s = typeof v === 'string' ? v.replace(/\s+/g, ' ').trim() : ''; return s.length > n ? s.slice(0, n - 1) + '…' : s; };
const httpsUrl = v => (typeof v === 'string' && /^https:\/\/[^\s"'<>]+$/i.test(v) ? v : '');
// Google keeps notes as HTML. This reads the words only; nothing in it is run or loaded.
function plainNotes(html) {
  if (typeof html !== 'string' || !html) return '';
  const doc = new DOMParser().parseFromString(html.replace(/<br\s*\/?>|<\/?(p|div|ul|ol|li)\b[^>]*>/gi, '$&\n'), 'text/html');
  doc.querySelectorAll('script,style').forEach(x => x.remove());
  const s = (doc.body.textContent || '').replace(/[ \t\u00a0]+/g, ' ').replace(/ ?\n ?/g, '\n').replace(/\n{2,}/g, '\n').trim();
  return s.length > 600 ? s.slice(0, 599) + '…' : s;
}
function kindOf(v) {
  if (/\binterviews?\b/i.test(v.title || '')) return 'Interview';
  if (v.type === 'outOfOffice') return 'Out of office';
  if (v.type === 'focusTime') return 'Focus time';
  return v.count > 0 || v.join ? 'Meeting' : 'Event';
}
const isDay = s => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s);

// One event as Star Desk keeps it, in this device's time. Returns null for anything unreadable.
export function clean(v) {
  if (!v || typeof v !== 'object') return null;
  const e = { id: String(v.id || ''), title: text(v.title, 200) || '(No title)', kind: kindOf(v) };
  if (!e.id) return null;
  if (v.allDay) {
    if (!isDay(v.start)) return null;
    e.date = v.start;
    const last = isDay(v.end) ? addDays(v.end, -1) : v.start; // Google's end day is the day after
    e.to = last > e.date ? last : e.date;
  } else {
    const a = new Date(v.start), b = new Date(v.end);
    if (isNaN(a)) return null;
    e.date = ymd(a); e.time = hmOf(a);
    const z = isNaN(b) || b < a ? a : b;
    e.end = z > a ? hmOf(z) : '';
    e.to = ymd(z);
    if (e.to > e.date && hmOf(z) === '00:00') e.to = addDays(e.to, -1); // ends at midnight
  }
  const place = text(v.place, 200), inPlace = (place.match(/https:\/\/[^\s"'<>]+/i) || [''])[0];
  e.join = httpsUrl(v.join) || inPlace;
  e.place = inPlace ? text(place.replace(inPlace, '').replace(/^[\s,;:()-]+|[\s,;:()-]+$/g, ''), 200) : place;
  e.link = httpsUrl(v.link);
  e.notes = plainNotes(v.notes);
  e.by = text(v.by, 80);
  e.reply = v.reply === 'needsAction' || v.reply === 'tentative' ? v.reply : '';
  e.guests = (Array.isArray(v.guests) ? v.guests : []).map(g => text(g, 80)).filter(Boolean).slice(0, 20);
  e.count = Math.max(+v.count || 0, e.guests.length);
  return e;
}

async function read() {
  const { url, token } = mailCfg();
  const first = `${todayYmd().slice(0, 8)}01`, min = addMonths(first, -2, 1), max = addMonths(first, 7, 1);
  const now = new Date().toISOString();
  let next;
  try {
    const iso = d => new Date(+d.slice(0, 4), +d.slice(5, 7) - 1, 1).toISOString();
    const out = await callScript(url, token, { events: { min: iso(min), max: iso(max) } });
    if (!Array.isArray(out.events)) throw new Error('The script did not send any calendar.');
    next = { url, at: now, tried: now, min, max: addDays(max, -1), events: out.events.map(clean).filter(Boolean), error: null };
  } catch (e) {
    // keep showing the last good copy
    next = { ...(data() || { url, at: null, min: null, max: null, events: [] }), tried: now, error: e.message };
  }
  if (mailCfg().url !== url) return; // disconnected or changed meanwhile
  cache = next; save();
}
// Looks at Google again. force: asked by the user, so also within 5 minutes or offline.
export function refresh(force = false) {
  if (!isOn()) { if (cache) { cache = null; save(); emit(); } return Promise.resolve(); }
  if (busy) return busy;
  const d = data();
  if (!force && ((d && Date.now() - Date.parse(d.tried) < FRESH) || navigator.onLine === false)) return Promise.resolve();
  busy = read().finally(() => { busy = null; emit(); });
  if (force) emit();
  return busy;
}

// ---------- showing ----------
export const find = id => { const d = data(); return (d && d.events.find(e => e.id === id)) || null; };
const REPLY = { needsAction: 'not answered yet', tentative: 'maybe' };

// Every event on every day it touches, between two dates (inclusive).
export function eventsBetween(a, b) {
  const d = data(), out = [];
  if (!d) return out;
  for (const e of d.events) {
    if (e.to < a || e.date > b) continue;
    const days = diffDays(e.date, e.to) + 1;
    for (let day = e.date > a ? e.date : a; day <= b && day <= e.to; day = addDays(day, 1)) {
      const first = day === e.date, n = diffDays(e.date, day) + 1;
      const sub = [
        e.kind,
        days > 1 ? `day ${n} of ${days}` : e.time && e.end ? `until ${fmtTime(e.end)}` : e.time ? '' : 'all day',
        e.place || (e.join ? 'video call' : ''), REPLY[e.reply] || ''
      ].filter(Boolean).join(' · ');
      out.push({ date: day, id: e.id, first, time: first ? e.time || null : null, title: e.title, kind: e.kind, sub, join: !!e.join });
    }
  }
  return out.sort((x, y) => x.date.localeCompare(y.date) || (x.time || '').localeCompare(y.time || '') || x.title.localeCompare(y.title));
}
