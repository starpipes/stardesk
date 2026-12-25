// Places, remembered kilometres and the sums behind a visit.
// A visit points at places by reference: 'Head office', a branch code (PTR), or the id of a
// saved local place { kind:'place', name }. Kilometres are kept once for each pair of places,
// { kind:'km', a, b, km }, and used in both directions.
import * as store from './store.js';

// ---------- rules from form TE-01 ----------
export const MODES = ['Car', 'Two Wheeler', 'Auto', 'Taxi', 'Bus', 'Train', 'Flight'];
export const modeLabel = m => (m === 'Two Wheeler' ? 'Two wheeler' : m || '');
const DEFAULT_CFG = {
  name: 'Nilin', dept: 'Finance', company: 'Star Pipes and Fittings', address: '',
  perkm: { 'Car': 15, 'Two Wheeler': 6 },
  fixed: {
    PTR: { tw: 130, car: 330 }, CLY: { tw: 130, car: 320 }, VPA: { tw: 160, car: 405 }, MLR: { tw: 180, car: 450 },
    MKA: { tw: 330, car: 825 }, MTKR: { tw: 140, car: 360 }, PTKD: { tw: 290, car: 725 }, PUTHRY: { tw: 250, car: 630 }
  },
  names: { PTR: 'Pottore', CLY: 'Choolissery', VPA: 'Star Flex', MLR: 'Minalur', MKA: 'Mullurkara', MTKR: 'Star Water Tanks', PTKD: 'Star Sanitary', PUTHRY: 'Puthry' }
};
const CFG_ID = '5d1e0c1a-0002-4a5a-9a00-c1a1c0f90001';
export function getCfg() {
  const r = store.get(CFG_ID) || {};
  return {
    ...DEFAULT_CFG, ...r,
    perkm: { ...DEFAULT_CFG.perkm, ...(r.perkm || {}) },
    fixed: r.fixed && Object.keys(r.fixed).length ? r.fixed : DEFAULT_CFG.fixed,
    names: { ...DEFAULT_CFG.names, ...(r.names || {}) }
  };
}
export function saveCfg(patch) {
  const cur = getCfg();
  const fields = { name: cur.name, dept: cur.dept, company: cur.company, address: cur.address || '', perkm: cur.perkm, fixed: cur.fixed, names: cur.names, ...patch };
  if (store.get(CFG_ID)) store.update(CFG_ID, fields); else store.create('claimcfg', fields, { id: CFG_ID });
}

// ---------- names ----------
export const HO = 'Head office';
export const isHO = s => /^head\s*off/i.test(s || '') || /^HO$/i.test(s || '');
const codeOf = (s, cfg) => { const c = String(s || '').trim().toUpperCase(); return c && (cfg.fixed[c] || cfg.names[c]) ? c : null; };

// "SBI BANK", "S.B.I" and "sbi" are all read as "sbi"
const COMMON = ['bank', 'office', 'branch', 'the', 'ltd', 'pvt', 'limited', 'and', 'co'];
export function norm(s) {
  const all = String(s || '').toLowerCase().replace(/[^\p{L}\p{N} ]+/gu, '').replace(/\s+/g, ' ').trim().split(' ');
  const w = all.filter(x => !COMMON.includes(x));
  return (w.length ? w : all).join('');
}
function distance(a, b) {
  let prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const row = [i];
    for (let j = 1; j <= b.length; j++) row[j] = Math.min(prev[j] + 1, row[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    prev = row;
  }
  return prev[b.length];
}
// saved: the saved name, typed: what was typed; both already through norm()
function alike(saved, typed) {
  if (!saved || !typed) return false;
  return saved.includes(typed) || (saved.length >= 3 && typed.includes(saved)) || (typed.length >= 5 && distance(saved, typed) <= (typed.length > 7 ? 2 : 1));
}

// A merged place points at the one that was kept.
function follow(p, cfg) {
  for (let i = 0; i < 10 && p && p.merged_into; i++) {
    const c = codeOf(p.merged_into, cfg);
    if (c) return c;
    const n = store.get(p.merged_into);
    if (!n) break;
    p = n;
  }
  return p.id;
}
// Any way a place was written, now or in an older visit → one reference.
export function refOf(s, cfg = getCfg()) {
  if (!s) return '';
  if (isHO(s)) return HO;
  const c = codeOf(s, cfg);
  if (c) return c;
  const r = store.get(s);
  if (r && r.kind === 'place') return follow(r, cfg);
  const n = norm(s);
  const byName = Object.keys(cfg.fixed).find(k => norm(cfg.names[k]) === n);
  if (byName) return byName;
  const p = store.list('place').find(x => norm(x.name) === n);
  return p ? follow(p, cfg) : s;
}
// The app shows full names; the short code is used only on the printed TE-01 form.
export function placeName(s, cfg = getCfg()) {
  const r = refOf(s, cfg);
  if (r === HO) return HO;
  if (cfg.names[r]) return cfg.names[r];
  const p = store.get(r);
  if (p && p.kind === 'place') return p.name;
  return /^[0-9a-f]{8}-[0-9a-f]{4}-/.test(r) ? 'A place' : r;
}
// On the form: a branch by its code, a local place by its name. A claim already handed in
// keeps the names it was printed with (names: place id → name).
export function formName(s, names, cfg = getCfg()) {
  const p = store.get(s);
  if (p && p.kind === 'place') { if (names && names[s]) return names[s]; const r = refOf(s, cfg); return cfg.names[r] ? r : placeName(r, cfg); }
  return s || '';
}

export const placeList = (cfg = getCfg()) => Object.keys(cfg.fixed).map(code => ({ code, name: cfg.names[code] || code, tw: cfg.fixed[code].tw, car: cfg.fixed[code].car }));

// ---------- one visit ----------
// Same calculation as the TE-01 sheet, for visits saved before routes came in.
export function calc(v, cfg = getCfg()) {
  const a = String(v.from || '').trim().toUpperCase(), b = String(v.to || '').trim().toUpperCase();
  if (v.mode && !cfg.perkm[v.mode]) return { rate: null, amount: +v.actual || 0, isFixed: false, isActual: true };
  const both = a + ' | ' + b;
  const hasHO = /HEAD\s*OFF|(^|[^A-Z])HO([^A-Z]|$)/.test(both);
  const found = Object.keys(cfg.fixed).filter(k => new RegExp('(^|[^A-Z])' + k + '([^A-Z]|$)').test(both));
  const code = hasHO && found.length === 1 ? found[0] : null;
  const fixed = !v.rt ? null : code && (v.mode === 'Car' ? cfg.fixed[code].car : v.mode === 'Two Wheeler' ? cfg.fixed[code].tw : null);
  const override = v.rate !== null && v.rate !== undefined && v.rate !== '' && !isNaN(parseFloat(v.rate));
  if (fixed && !override) return { rate: fixed, amount: fixed, isFixed: true, isActual: false, code };
  const rate = override ? parseFloat(v.rate) : (cfg.perkm[v.mode] || 0);
  const km = parseFloat(v.km) || 0;
  return { rate: rate || null, amount: km && rate ? km * rate : (override && !km ? rate : 0), isFixed: false, isActual: false, code };
}
// stored figures win, so old claims keep the rates of their time
export const figures = v => (v.amount !== undefined && v.amount !== null ? { rate: v.calc_rate ?? null, amount: +v.amount || 0, isFixed: !!v.is_fixed, isActual: !!v.is_actual } : calc(v));

// The parts of a visit, one for each row on the form:
// [{ from, to, mode, km, rate, amount, actual, fixed, rt }]
export function legsOf(v) {
  if (Array.isArray(v.legs) && v.legs.length) return v.legs.map(l => ({ ...l, fixed: false, rt: false }));
  const f = figures(v);
  return [{ from: v.from, to: v.to, mode: v.mode, km: f.isFixed || f.isActual ? '' : v.km, rate: f.rate, amount: f.amount, actual: f.isActual, fixed: f.isFixed, rt: !!v.rt }];
}
export const kmOf = v => Math.round(legsOf(v).reduce((s, l) => s + (l.fixed || l.actual ? 0 : (+l.km || 0)), 0) * 100) / 100;

// The fixed charge: one branch and head office, there and back by the same car or two wheeler.
export function fixedCharge(a, b, mode, cfg = getCfg()) {
  const x = refOf(a, cfg), y = refOf(b, cfg);
  const code = x === HO ? y : y === HO ? x : null;
  const f = code && cfg.fixed[code];
  if (!f) return 0;
  return +(mode === 'Car' ? f.car : mode === 'Two Wheeler' ? f.tw : 0) || 0;
}

// A saved visit → { start, stops, back, legs } for the route editor.
export function routeOf(v, cfg = getCfg()) {
  const L = legsOf(v);
  if (L.length === 1) {
    const l = L[0];
    const start = refOf(l.from, cfg) || HO, to = refOf(l.to, cfg);
    if (l.fixed) return { start, stops: to ? [to] : [], back: true, legs: [l, { ...l, from: l.to, to: l.from }] };
    // an older round trip by km: the distance and the money were for both ways
    if (l.rt && to) {
      const half = n => (+n > 0 ? Math.round(+n * 50) / 100 : n);
      const one = { ...l, km: half(l.km), amount: half(l.amount), rt: false };
      return { start, stops: [to], back: true, legs: [one, { ...one, from: l.to, to: l.from }] };
    }
    return { start, stops: to ? [to] : [], back: false, legs: L };
  }
  const start = refOf(L[0].from, cfg);
  const stops = L.map(l => refOf(l.to, cfg));
  const back = stops.length > 1 && stops[stops.length - 1] === start;
  if (back) stops.pop();
  return { start, stops, back, legs: L };
}

const joinThen = a => (a.length < 2 ? a.join('') : a.length === 2 ? `${a[0]}, then ${a[1]}` : a.join(', '));
// "Pottore (R/T)", "Choolissery, then Star Flex", "Star Flex → SBI"
export function routeTitle(v, cfg = getCfg()) {
  const name = s => placeName(s, cfg);
  const L = legsOf(v);
  if (L.length === 1) {
    const l = L[0], rt = l.rt ? ' (R/T)' : '';
    if (isHO(l.from) && l.to) return `${name(l.to)}${rt}`;
    if (isHO(l.to) && l.from) return `${name(l.from)}${rt}`;
    return `${name(l.from) || '?'} → ${name(l.to) || '?'}`;
  }
  const r = routeOf(v, cfg);
  const stops = joinThen(r.stops.map(name));
  return r.start === HO ? stops : `${name(r.start)} → ${stops}`;
}
export function visitTitle(v, cfg = getCfg()) {
  const L = legsOf(v);
  const viaHO = L.some(l => isHO(l.from) || isHO(l.to));
  return viaHO || L.length > 1 ? `Visit · ${routeTitle(v, cfg)}` : routeTitle(v, cfg);
}

// ---------- local places ----------
// How often each place is visited: reference → times.
export function placeUse(cfg = getCfg()) {
  const m = new Map();
  for (const v of store.list('visit')) {
    const seen = new Set(legsOf(v).flatMap(l => [refOf(l.from, cfg), refOf(l.to, cfg)]));
    for (const r of seen) m.set(r, (m.get(r) || 0) + 1);
  }
  return m;
}
// Saved local places, the most used first. all: also the ones taken off the list.
export function localPlaces({ all = false, cfg = getCfg() } = {}) {
  const use = placeUse(cfg);
  return store.list('place').filter(p => !p.merged_into && (all || !p.hidden))
    .map(p => ({ id: p.id, name: p.name, hidden: !!p.hidden, used: use.get(p.id) || 0 }))
    .sort((a, b) => b.used - a.used || a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }));
}
// Saved places that match what was typed, the closest first. skip: a place to leave out.
export function findPlaces(typed, { cfg = getCfg(), skip = '' } = {}) {
  const n = norm(typed);
  if (!n) return [];
  const all = [...placeList(cfg).map(p => ({ ref: p.code, name: p.name, branch: true })), ...localPlaces({ all: true, cfg }).map(p => ({ ref: p.id, name: p.name, hidden: p.hidden }))];
  return all.filter(p => p.ref !== skip).map(p => {
    const m = norm(p.name);
    if (!alike(m, n)) return null;
    return { ...p, exact: m === n, rank: m === n ? 0 : m.startsWith(n) || n.startsWith(m) ? 1 : m.includes(n) ? 2 : 3 };
  }).filter(Boolean).sort((a, b) => a.rank - b.rank || (a.hidden ? 1 : 0) - (b.hidden ? 1 : 0));
}
// different: a saved place the user said is not this one, so Settings does not ask again
export function addPlace(name, different = '') {
  return store.create('place', { name: String(name).replace(/\s+/g, ' ').trim(), not: different ? [different] : [] });
}
export const showPlace = id => { const p = store.get(id); if (p && p.kind === 'place' && p.hidden) store.update(id, { hidden: false }); };
// Merging keeps the record, so a claim already handed in still prints the old name.
export const mergePlace = (id, into) => store.update(id, { merged_into: into });
export function removePlace(id) {
  if (placeUse().get(id)) return store.update(id, { hidden: true });
  return store.remove(id);
}
// Two saved places with names that look the same, unless they were kept apart before.
export function lookAlikes(cfg = getCfg()) {
  const all = [...localPlaces({ cfg }).map(p => ({ ref: p.id, name: p.name, not: (store.get(p.id) || {}).not || [], used: p.used }))];
  const branches = placeList(cfg).map(p => ({ ref: p.code, name: p.name, not: [], branch: true, used: 1e9 }));
  const out = [];
  all.forEach((a, i) => {
    for (const b of [...branches, ...all.slice(i + 1)]) {
      if (a.not.includes(b.ref) || b.not.includes(a.ref)) continue;
      const x = norm(a.name), y = norm(b.name);
      if (!alike(x, y) && !alike(y, x)) continue;
      // keep the branch, or the one used more, or the shorter name
      const keepB = b.branch || b.used > a.used || (b.used === a.used && b.name.length < a.name.length);
      out.push(keepB ? { keep: b, drop: a } : { keep: a, drop: b });
    }
  });
  return out;
}
export function keepApart(a, b) {
  const p = store.get(a) || store.get(b);
  const other = p.id === a ? b : a;
  store.update(p.id, { not: [...new Set([...(p.not || []), other])] });
}

// Places typed into older visits become saved places, so they are offered next time.
export function savePastPlaces() {
  const cfg = getCfg();
  for (const v of store.list('visit')) {
    if (Array.isArray(v.legs) && v.legs.length) continue;
    for (const s of [v.from, v.to]) {
      const name = String(s || '').replace(/\s+/g, ' ').trim();
      if (!name || isHO(name) || codeOf(name, cfg) || refOf(name, cfg) !== name) continue;
      const id = store.stableId('c1a10d02', norm(name));
      if (!store.has(id)) store.create('place', { name, not: [] }, { id });
    }
  }
}

// ---------- remembered km ----------
export const pairKey = (a, b) => [a, b].sort().join('|');
const kmId = k => store.stableId('c1a10d01', k);
// Every known distance: pair → { a, b, km }. Saved figures win; before that, the last visit's.
export function kmTable(cfg = getCfg()) {
  const m = new Map();
  const put = (a, b, km) => { if (a && b && a !== b) { const k = pairKey(a, b); if (+km > 0) m.set(k, { a, b, km: +km }); else m.delete(k); } };
  for (const v of store.list('visit').sort((x, y) => (x.date || '').localeCompare(y.date || ''))) {
    for (const l of legsOf(v)) if (!l.fixed && !l.actual && !l.rt) if (+l.km > 0) put(refOf(l.from, cfg), refOf(l.to, cfg), l.km);
  }
  const recs = store.list('km').map(r => ({ r, a: refOf(r.a, cfg), b: refOf(r.b, cfg) }));
  // a figure kept under a merged name gives way to the one kept under the name in use
  const direct = x => (x.a === x.r.a && x.b === x.r.b ? 1 : 0);
  recs.sort((x, y) => direct(x) - direct(y)).forEach(x => put(x.a, x.b, x.r.km));
  return m;
}
// km: 0 forgets the distance.
export function setKm(a, b, km) {
  if (!a || !b || a === b) return;
  const id = kmId(pairKey(a, b));
  const cur = store.get(id);
  const n = Math.round((+km || 0) * 100) / 100;
  if (cur && cur.km === n) return;
  if (store.has(id)) store.update(id, { a, b, km: n, deleted: false }); else store.create('km', { a, b, km: n }, { id });
}

// A branch code changed in Settings: visits, routes and distances follow it.
export function renameCode(from, to) {
  const swap = s => (String(s || '').toUpperCase() === from ? to : s);
  for (const x of store.list('visit')) {
    const p = {};
    if (swap(x.from) !== x.from) p.from = to;
    if (swap(x.to) !== x.to) p.to = to;
    if (Array.isArray(x.legs) && x.legs.some(l => swap(l.from) !== l.from || swap(l.to) !== l.to)) p.legs = x.legs.map(l => ({ ...l, from: swap(l.from), to: swap(l.to) }));
    if (Object.keys(p).length) store.update(x.id, p);
  }
  for (const r of store.list('km')) if (r.a === from || r.b === from) { const { a, b, km } = r; store.remove(r.id); setKm(swap(a), swap(b), km); }
  for (const p of store.list('place')) if (p.merged_into === from) store.update(p.id, { merged_into: to });
}
