// Add or edit a visit: tap the places in the order they are visited. The way back is added by
// itself, km already entered once are filled in, and each part can have its own mode.
import * as store from '../store.js';
import { esc, icon, toast, openSheet, closeSheet } from '../ui.js';
import { todayYmd } from '../dates.js';
import {
  HO, MODES, modeLabel, getCfg, placeList, localPlaces, placeName, findPlaces, addPlace, showPlace,
  kmTable, setKm, pairKey, routeOf, fixedCharge, refOf
} from '../places.js';

const LOCAL_MAX = 10;
const round2 = n => Math.round(n * 100) / 100;
const inr = n => '₹' + (+n || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 });
const num = s => { const n = parseFloat(String(s ?? '').replace(/[^\d.]/g, '')); return n > 0 ? n : 0; };

// defaults: { date, purpose, route: { start, stops, back, legs } }. onSaved(date) after a save.
export function openVisitSheet(id, defaults = {}, { onSaved = null } = {}) {
  const v0 = id ? store.get(id) : null;
  if (id && !v0) return;
  const cfg = getCfg();
  const table = kmTable(cfg);
  const r0 = v0 ? routeOf(v0, cfg) : defaults.route || { start: HO, stops: [], back: true, legs: [] };
  let start = r0.start, stops = [...r0.stops], back = r0.back;
  // the first part sets the mode for the rest until one is changed
  let base = (r0.legs[0] && r0.legs[0].mode) || 'Car';
  const part = new Map();   // part of the route → { mode, cost, rate, rateMode }
  const own = new Map();    // pair → km kept in this visit
  const typed = new Map();  // pair → km typed now
  let finding = false, q = '', ask = null, modeOpen = -1, startOpen = false;

  const legs = () => {
    const out = [], n = {};
    let a = start;
    const add = b => { const k = `${a}>${b}`; n[k] = (n[k] || 0) + 1; out.push({ a, b, key: `${k}#${n[k]}`, pair: pairKey(a, b) }); a = b; };
    stops.forEach(add);
    if (back && stops.length && a !== start) add(start);
    return out;
  };
  const get = l => part.get(l.key) || {};
  const set = (l, patch) => part.set(l.key, { ...get(l), ...patch });
  const modeOf = l => get(l).mode || base;
  legs().forEach((l, i) => {
    const s = r0.legs[i];
    if (!s) return;
    if (s.mode && s.mode !== base) set(l, { mode: s.mode });
    if (!v0) return;
    if (s.actual) set(l, { cost: String(s.amount || '') });
    else if (!s.fixed) { set(l, { rate: +s.rate || 0, rateMode: s.mode }); if (+s.km > 0) own.set(l.pair, String(s.km)); }
  });
  const kmText = l => (typed.has(l.pair) ? typed.get(l.pair) : own.has(l.pair) ? own.get(l.pair) : table.has(l.pair) ? String(table.get(l.pair).km) : '');
  const perKm = l => { const m = modeOf(l), p = get(l); return p.rate && p.rateMode === m ? p.rate : cfg.perkm[m] || 0; };
  const isKm = l => !!cfg.perkm[modeOf(l)];
  const name = r => placeName(r, cfg);

  // one branch, there and back from head office by the same car or two wheeler
  const fixed = () => {
    const L = legs();
    if (L.length !== 2 || stops.length !== 1 || modeOf(L[0]) !== modeOf(L[1])) return 0;
    if (v0 && v0.is_fixed && !v0.legs && v0.mode === modeOf(L[0]) && r0.start === start && r0.stops[0] === stops[0]) return +v0.amount || 0;
    return fixedCharge(L[0].a, L[0].b, modeOf(L[0]), cfg);
  };

  const html = `
  <form class="tf vf" novalidate>
    <div class="sh-top" style="margin-bottom:0"><h2>${v0 ? 'Visit' : 'Add a visit'}</h2><button type="button" class="ibtn" data-s="close" aria-label="Close">${icon('x')}</button></div>
    <label class="fl"><span>Date</span><input class="inp" type="date" name="date" value="${(v0 ? v0.date : defaults.date || todayYmd()) || ''}"></label>
    <div class="fl"><span id="vf-br">Branches</span><div class="chips-row" data-g="branch" role="group" aria-labelledby="vf-br"></div></div>
    <div class="fl"><span id="vf-lo">Local places</span><div class="chips-row" data-g="local" role="group" aria-labelledby="vf-lo"></div></div>
    <div data-g="find" hidden></div>
    <div class="fl"><span>Your route</span><div class="rt" data-g="route"></div></div>
    <label class="fl"><span>Purpose of journey</span><input class="inp" name="purpose" value="${esc(v0 ? v0.purpose || '' : defaults.purpose || '')}" placeholder="e.g. Stock audit, bank work" autocomplete="off"></label>
    <div class="amt-box" data-s="amt" aria-live="polite"></div>
    <p class="ferr" data-s="err" role="alert" hidden></p>
    <div class="sh-acts">
      ${v0 ? `<button type="button" class="btn danger" data-s="delete">${icon('trash')}Delete</button>` : ''}
      <span class="sp"></span>
      <button type="button" class="btn" data-s="close">Cancel</button>
      <button type="submit" class="btn primary">${v0 ? 'Save' : 'Add visit'}</button>
    </div>
  </form>`;

  openSheet(html, {
    label: v0 ? 'Visit' : 'Add a visit',
    onMount(el) {
      const form = el.querySelector('form');
      const f = form.elements;
      const $ = s => el.querySelector(s);
      const err = $('[data-s="err"]');
      const showErr = (msg, field) => { err.textContent = msg; err.hidden = false; if (field) { field.focus(); field.scrollIntoView({ block: 'center' }); } };

      const chips = () => {
        const chip = (ref, label) => {
          const at = stops.map((s, i) => (s === ref ? i + 1 : 0)).filter(Boolean);
          return `<button type="button" class="chip" data-add="${esc(ref)}" aria-pressed="${at.length > 0}">${at.length ? `<span class="ch-n">${at.join(', ')}</span>` : ''}${esc(label)}</button>`;
        };
        $('[data-g="branch"]').innerHTML = (start !== HO ? chip(HO, HO) : '') + placeList(cfg).map(p => chip(p.code, p.name)).join('');
        const local = localPlaces({ all: true, cfg });
        const shown = local.filter((p, i) => stops.includes(p.id) || (!p.hidden && local.filter(x => !x.hidden).indexOf(p) < LOCAL_MAX));
        $('[data-g="local"]').innerHTML = shown.map(p => chip(p.id, p.name)).join('') + `<button type="button" class="chip dashed" data-find aria-expanded="${finding}">${icon('plus')}Other place</button>`;
      };

      const results = () => {
        const box = $('[data-g="res"]');
        if (!box) return;
        const t = q.trim();
        if (ask) {
          box.innerHTML = `<div class="dup"><b>You already have ${esc(ask.name)}.</b><span>Is “${esc(t)}” the same place?</span><div><button type="button" class="btn sm primary" data-use="${esc(ask.ref)}">Yes, use ${esc(ask.name)}</button><button type="button" class="btn sm" data-new="1">No, save as new</button></div></div>`;
          return;
        }
        if (!t) { box.innerHTML = '<p class="hint">Type a name, like a bank or the audit office.</p>'; return; }
        const m = findPlaces(t, { cfg }).slice(0, 6);
        const same = m.some(p => p.name.toLowerCase() === t.toLowerCase());
        box.innerHTML = m.map(p => {
          const k = table.get(pairKey(HO, p.ref));
          return `<button type="button" class="pk-o" data-use="${esc(p.ref)}">${icon('pin')}<span class="pk-ot"><b>${esc(p.name)}</b><small>${p.branch ? 'Branch' : 'Saved place'}${k ? `, ${k.km} km from Head office` : ''}</small></span></button>`;
        }).join('') + (same ? '' : `<button type="button" class="pk-o add" data-new="0">${icon('plus')}<span class="pk-ot"><b>Save “${esc(t)}” as a new place</b></span></button>`);
      };
      const find = () => {
        const box = $('[data-g="find"]');
        box.hidden = !finding;
        box.innerHTML = finding ? `<div class="findbox"><label class="pk-q">${icon('search')}<input type="search" data-q placeholder="Find or type a place" aria-label="Find or type a place" autocomplete="off" enterkeyhint="search"></label><div data-g="res"></div></div>` : '';
        if (finding) { const i = box.querySelector('[data-q]'); i.value = q; results(); i.focus({ preventScroll: true }); box.scrollIntoView({ block: 'nearest' }); }
      };

      const route = () => {
        const L = legs(), fx = fixed();
        const strip = (items, attr) => `<div class="rt-pick" role="group">${items.map(([v, l, on]) => `<button type="button" class="chip" ${attr}="${esc(v)}" aria-pressed="${on}">${esc(l)}</button>`).join('')}</div>`;
        let h = `<div class="rt-s end"><i></i><button type="button" class="rt-b" data-startopen aria-expanded="${startOpen}" aria-label="Start from ${esc(name(start))}. Change">${esc(name(start))}${icon('down')}</button><small>Start</small></div>`;
        if (startOpen) {
          const opts = [[HO, HO], ...placeList(cfg).map(p => [p.code, p.name]), ...localPlaces({ cfg }).map(p => [p.id, p.name])];
          h += `<div class="rt-x">${strip(opts.map(([r, l]) => [r, l, r === start]), 'data-start')}</div>`;
        }
        if (!stops.length) h += '<div class="rt-l"><p class="rt-e">Tap the places above in the order you visit them.</p></div>';
        L.forEach((l, i) => {
          const m = modeOf(l), from = esc(name(l.a)), to = esc(name(l.b));
          h += `<div class="rt-l"><button type="button" class="rt-m" data-modeopen="${i}" aria-expanded="${modeOpen === i}" aria-label="${from} to ${to}, by ${esc(modeLabel(m))}. Change"><span>${esc(modeLabel(m))}</span>${icon('down')}</button>`;
          if (fx) h += '<span class="rt-t">Fixed branch charge</span>';
          else if (isKm(l)) h += `<label class="rt-k"><input inputmode="decimal" value="${esc(kmText(l))}" placeholder="?" data-km="${i}" aria-label="Kilometres, ${from} to ${to}" autocomplete="off"><span>km</span></label><span class="rt-t" data-tag="${i}"></span>`;
          else h += `<label class="rt-k wide"><span>₹</span><input inputmode="decimal" value="${esc(get(l).cost || '')}" placeholder="Fare" data-cost="${i}" aria-label="Fare paid, ${from} to ${to}" autocomplete="off"></label><span class="rt-t">Actual fare</span>`;
          h += '</div>';
          if (modeOpen === i) h += `<div class="rt-x on">${strip(MODES.map(x => [x, modeLabel(x), x === m]), 'data-mode')}</div>`;
          if (i >= stops.length) h += `<div class="rt-s end"><i></i><b>${to}</b><small>Back</small><button type="button" class="ibtn sm" data-back aria-label="Remove the return journey" title="Remove the return journey">${icon('x')}</button></div>`;
          else h += `<div class="rt-s"><i>${i + 1}</i><b>${to}</b>${i > 0 ? `<button type="button" class="ibtn sm" data-up="${i}" aria-label="Move ${to} earlier" title="Move earlier">${icon('up')}</button>` : ''}<button type="button" class="ibtn sm" data-del="${i}" aria-label="Remove ${to}" title="Remove">${icon('x')}</button></div>`;
        });
        if (stops.length && !back && stops[stops.length - 1] !== start) h += `<div class="rt-l"><button type="button" class="chip dashed" data-back>${icon('plus')}Return to ${esc(name(start))}</button></div>`;
        $('[data-g="route"]').innerHTML = h;
        total();
      };

      // the sum, and the word beside each km box; returns what is still missing
      const total = () => {
        const L = legs(), fx = fixed();
        let sum = 0, kms = 0;
        const need = [];
        L.forEach((l, i) => {
          if (isKm(l)) {
            const k = num(kmText(l)), r = perKm(l);
            if (k) { sum += round2(k * r); kms += k; } else need.push(i);
            const tag = $(`[data-tag="${i}"]`);
            if (tag) {
              const known = table.has(l.pair) ? table.get(l.pair).km : 0;
              const nw = k && typed.has(l.pair) && k !== known;
              const other = k && !nw && k !== known;
              tag.textContent = `${!k ? 'Enter it once' : nw ? 'Saved for next time' : other ? 'This visit only' : 'Remembered'}${k && r !== cfg.perkm[modeOf(l)] ? ` · ₹${r} per km` : ''}`;
              tag.className = `rt-t${!k ? ' warn' : nw ? ' ok' : ''}`;
              $(`[data-km="${i}"]`).closest('.rt-k').classList.toggle('need', !k);
            }
          } else {
            const c = num(get(l).cost);
            if (c) sum += c; else need.push(i);
            const box = $(`[data-cost="${i}"]`);
            if (box) box.closest('.rt-k').classList.toggle('need', !c);
          }
        });
        const a = $('[data-s="amt"]');
        if (!stops.length) a.innerHTML = '<span>Add a place to see the amount</span>';
        else if (fx) a.innerHTML = `<b>${esc(inr(fx))}</b><span>Round trip, fixed branch charge</span>`;
        else a.innerHTML = `<b>${esc(inr(round2(sum)))}</b><span>${[kms ? `${round2(kms)} km` : '', need.length ? `${need.length} ${need.length === 1 ? 'part' : 'parts'} still to fill` : ''].filter(Boolean).join(', ')}</span>`;
        return { fx, sum: round2(sum), kms: round2(kms), need: fx ? [] : need };
      };

      const tidy = () => {
        // the same place twice in a row is one stop
        stops = stops.filter((s, i) => s !== (i ? stops[i - 1] : start));
      };
      const all = () => { tidy(); err.hidden = true; modeOpen = -1; startOpen = false; chips(); find(); route(); };
      const add = ref => {
        if (stops[stops.length - 1] === ref) stops.pop();
        else stops.push(ref);
        showPlace(ref);
        finding = false; q = ''; ask = null;
        all();
      };
      const addNew = sure => {
        const t = q.trim();
        if (!t) return;
        const m = findPlaces(t, { cfg });
        if (!sure && m.length) { ask = m[0]; results(); const b = $('[data-g="res"] .btn'); if (b) b.focus({ preventScroll: true }); return; }
        add(addPlace(t, ask ? ask.ref : '').id);
      };

      form.addEventListener('click', e => {
        const b = e.target.closest('button');
        if (!b) return;
        const d = b.dataset;
        if (d.add) add(d.add);
        else if ('find' in d) { finding = !finding; q = ''; ask = null; chips(); find(); }
        else if (d.use) add(d.use);
        else if (d.new) addNew(d.new === '1');
        else if (d.up) { const s = stops.splice(+d.up, 1)[0]; stops.splice(+d.up - 1, 0, s); all(); }
        else if (d.del) { stops.splice(+d.del, 1); all(); }
        else if ('back' in d) { back = !back; all(); }
        else if (d.modeopen) { modeOpen = modeOpen === +d.modeopen ? -1 : +d.modeopen; startOpen = false; route(); if (modeOpen >= 0) { const c = $('.rt-x [aria-pressed="true"]'); if (c) c.focus({ preventScroll: true }); } }
        else if (d.mode) {
          const L = legs(), i = modeOpen;
          if (i === 0) { base = d.mode; set(L[0], { mode: null }); } else set(L[i], { mode: d.mode });
          modeOpen = -1; err.hidden = true;
          route();
          const n = $(`[data-modeopen="${i}"]`); if (n) n.focus({ preventScroll: true });
        }
        else if ('startopen' in d) { startOpen = !startOpen; modeOpen = -1; route(); }
        else if (d.start) { start = d.start; all(); }
        else if (d.s === 'delete') {
          const snap = store.snapshot(v0.id);
          store.remove(v0.id);
          closeSheet();
          toast('Visit deleted', { actionLabel: 'Undo', action: () => store.restore(snap) });
        }
      });
      form.addEventListener('input', e => {
        const t = e.target, d = t.dataset;
        if ('q' in d) { q = t.value; ask = null; results(); return; }
        if (d.km) {
          const L = legs(), l = L[+d.km];
          typed.set(l.pair, t.value);
          L.forEach((x, i) => { if (i !== +d.km && x.pair === l.pair) { const o = $(`[data-km="${i}"]`); if (o) o.value = t.value; } });
          err.hidden = true; total();
        } else if (d.cost) { set(legs()[+d.cost], { cost: t.value }); err.hidden = true; total(); }
      });
      form.addEventListener('keydown', e => {
        if (e.key !== 'Enter' || !('q' in e.target.dataset)) return;
        e.preventDefault();
        const m = findPlaces(q, { cfg });
        if (m[0] && m[0].exact) add(m[0].ref); else addNew(false);
      });

      form.addEventListener('submit', e => {
        e.preventDefault();
        if (!f.date.value) return showErr('Pick the date of the visit.', f.date);
        if (!stops.length) return showErr('Where did you go? Tap a place above, or Other place.');
        const t = total(), L = legs();
        if (t.need.length) {
          const i = t.need[0];
          return showErr(`${isKm(L[i]) ? 'Enter the km' : 'Enter the fare'} from ${name(L[i].a)} to ${name(L[i].b)}.`, $(`[data-km="${i}"], [data-cost="${i}"]`));
        }
        const common = { date: f.date.value, purpose: f.purpose.value.trim() };
        let fields;
        if (t.fx) {
          fields = { ...common, from: L[0].a, to: L[0].b, mode: modeOf(L[0]), rt: true, km: '', rate: '', actual: '', amount: t.fx, calc_rate: t.fx, is_fixed: true, is_actual: false, legs: null };
        } else {
          const parts = L.map(l => {
            if (!isKm(l)) return { from: l.a, to: l.b, mode: modeOf(l), km: '', rate: null, amount: num(get(l).cost), actual: true };
            const k = num(kmText(l)), r = perKm(l);
            return { from: l.a, to: l.b, mode: modeOf(l), km: k, rate: r, amount: round2(k * r), actual: false };
          });
          const rates = [...new Set(parts.filter(p => !p.actual).map(p => p.rate))];
          fields = {
            ...common, from: name(L[0].a), to: name(stops[stops.length - 1]), mode: parts[0].mode, rt: false, km: t.kms || '', rate: '', actual: '',
            amount: t.sum, calc_rate: rates.length === 1 ? rates[0] : null, is_fixed: false, is_actual: parts.every(p => p.actual), legs: parts
          };
          // remember each distance for next time
          L.forEach(l => { if (isKm(l) && (typed.has(l.pair) || !table.has(l.pair))) setKm(l.a, l.b, num(kmText(l))); });
        }
        if (v0) { store.update(v0.id, fields); toast(`Saved · ${inr(fields.amount)}`); }
        else {
          const r = store.create('visit', fields);
          toast(`Visit added · ${inr(r.amount)}`, { actionLabel: 'Undo', action: () => store.remove(r.id) });
        }
        if (onSaved) onSaved(common.date);
        closeSheet();
      });

      all();
    }
  });
}

// The same trip again: its places and modes, with today's rates and remembered km.
export function repeatRoute(v) {
  const cfg = getCfg();
  const r = routeOf(v, cfg);
  return { ...r, stops: r.stops.map(s => refOf(s, cfg)) };
}
