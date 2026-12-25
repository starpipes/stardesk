// Settings > Claims: branches with their fixed charge, local places, and remembered km.
import * as store from '../store.js';
import { esc, icon, toast, openSheet, closeSheet } from '../ui.js';
import { plural } from '../dates.js';
import {
  HO, getCfg, saveCfg, placeList, localPlaces, placeName, findPlaces, addPlace, mergePlace, removePlace, showPlace, placeUse,
  lookAlikes, keepApart, kmTable, setKm, pairKey, renameCode
} from '../places.js';

const num = x => { const n = parseFloat(String(x).replace(/[^\d.]/g, '')); return isNaN(n) ? null : n; };
const st = { allKm: false };
const KM_SHOWN = 8;

// ---------- the cards on the Settings screen ----------
export function placesCards() {
  const cfg = getCfg();
  const places = placeList(cfg), local = localPlaces({ cfg }), table = kmTable(cfg);
  const same = lookAlikes(cfg).slice(0, 3);
  const use = placeUse(cfg);
  const kms = [...table.values()].sort((x, y) => {
    const n = p => Math.min(p.a === HO ? 1e6 : use.get(p.a) || 0, p.b === HO ? 1e6 : use.get(p.b) || 0);
    return n(y) - n(x) || placeName(x.a, cfg).localeCompare(placeName(y.a, cfg));
  });
  const shown = st.allKm ? kms : kms.slice(0, KM_SHOWN);
  const kmSub = p => { const k = table.get(pairKey(HO, p.id)); return [k ? `${k.km} km from Head office` : '', p.used ? plural(p.used, 'visit') : 'Not used yet'].filter(Boolean).join(' · '); };
  return `
    ${same.length ? `<div class="card" style="margin-top:16px"><h3>Same place?</h3><p class="hint" style="margin-top:6px">These look alike. Merging keeps one name and one distance.</p>
      ${same.map(x => `<div class="mg"><div class="mg-n"><span>${esc(x.keep.name)}</span><span>${esc(x.drop.name)}</span></div><div class="acts-l"><button type="button" class="btn sm primary" data-act="mergePlace" data-a="${esc(x.drop.ref)}" data-b="${esc(x.keep.ref)}">Merge into ${esc(x.keep.name)}</button><button type="button" class="btn sm" data-act="keepBoth" data-a="${esc(x.drop.ref)}" data-b="${esc(x.keep.ref)}">Keep both</button></div></div>`).join('')}</div>` : ''}
    <div class="card" style="margin-top:16px">
      <div class="sh"><h3>Branches</h3><button type="button" class="btn sm" data-act="addPlace">${icon('plus')}Add branch</button></div>
      <p class="hint" style="margin-top:6px">Fixed charge for a round trip from head office. The app shows the full name; the short code is used only on the printed TE-01 form.</p>
      <div class="plc">${places.map(p => `<button type="button" class="plc-r" data-act="editPlace" data-v="${esc(p.code)}"><span class="plc-t"><b>${esc(p.name || p.code)}</b><small>Car ₹${esc(p.car)} · Two wheeler ₹${esc(p.tw)}</small></span><span class="plc-c"><small>on form</small><b>${esc(p.code)}</b></span>${icon('right')}</button>`).join('')}</div>
    </div>
    <div class="card" style="margin-top:16px">
      <div class="sh"><h3>Local places</h3><button type="button" class="btn sm" data-act="addLocal">${icon('plus')}Add place</button></div>
      <p class="hint" style="margin-top:6px">Banks, the audit office and other places you visit. A place you type in Add a visit is saved here by itself.</p>
      ${local.length ? `<div class="plc">${local.map(p => `<button type="button" class="plc-r" data-act="editLocal" data-id="${p.id}"><span class="plc-t"><b>${esc(p.name)}</b><small>${esc(kmSub(p))}</small></span>${icon('right')}</button>`).join('')}</div>` : ''}
    </div>
    <div class="card" style="margin-top:16px">
      <h3>Remembered km</h3>
      <p class="hint" style="margin-top:6px">${kms.length ? 'A change applies to new visits only.' : 'Enter the km once in a visit. It is kept here and filled in the next time.'}</p>
      ${kms.length ? `<div class="plc">${shown.map(k => `<button type="button" class="plc-r" data-act="editKm" data-a="${esc(k.a)}" data-b="${esc(k.b)}"><span class="plc-t"><b>${esc(String(k.km))} km</b><small>${esc(placeName(k.a === HO || k.b !== HO ? k.a : k.b, cfg))} and ${esc(placeName(k.a === HO || k.b !== HO ? k.b : k.a, cfg))}</small></span>${icon('right')}</button>`).join('')}</div>` : ''}
      ${kms.length > KM_SHOWN ? `<button type="button" class="btn sm" style="margin-top:8px" data-act="allKm">${st.allKm ? 'Show fewer' : `Show all ${kms.length}`}</button>` : ''}
    </div>`;
}

export const placeActions = {
  addPlace() { openPlaceSheet(null); },
  editPlace(el) { openPlaceSheet(el.dataset.v); },
  addLocal() { openLocalSheet(null); },
  editLocal(el) { openLocalSheet(el.dataset.id); },
  editKm(el) { openKmSheet(el.dataset.a, el.dataset.b); },
  allKm() { st.allKm = !st.allKm; return true; },
  mergePlace(el) { doMerge(el.dataset.a, el.dataset.b); },
  keepBoth(el) { keepApart(el.dataset.a, el.dataset.b); toast('Kept as two places'); }
};
function doMerge(id, into) {
  const from = placeName(id), snap = store.snapshot(id);
  mergePlace(id, into);
  toast(`${from} merged into ${placeName(into)}`, { actionLabel: 'Undo', action: () => store.restore(snap), duration: 8000 });
}

// ---------- a local place ----------
function openLocalSheet(id) {
  const p = id ? store.get(id) : null;
  if (id && !p) return;
  const cfg = getCfg();
  const used = id ? placeUse(cfg).get(id) || 0 : 0;
  const known = id ? kmTable(cfg).get(pairKey(HO, id)) : null;
  const html = `
  <form class="tf" novalidate>
    <div class="sh-top" style="margin-bottom:0"><div><h2>${p ? 'Edit place' : 'Add a place'}</h2><div class="sub">${p ? (used ? `Used in ${plural(used, 'visit')}` : 'Not used yet') : 'A bank, the audit office or any other place'}</div></div><button type="button" class="ibtn" data-s="close" aria-label="Close">${icon('x')}</button></div>
    <label class="fl"><span>Name</span><input class="inp" name="name" id="lp-name" value="${esc(p ? p.name : '')}" placeholder="e.g. SBI" autocomplete="off"></label>
    <label class="fl"><span>Km from Head office, one way</span><input class="inp" name="km" inputmode="decimal" value="${known ? known.km : ''}" placeholder="You can fill this in later" autocomplete="off"></label>
    <div data-s="dup" hidden></div>
    <p class="ferr" data-s="err" role="alert" hidden></p>
    <div class="sh-acts">
      ${p ? `<button type="button" class="btn danger" data-s="delete">${icon('trash')}Remove</button>` : ''}
      <span class="sp"></span>
      <button type="button" class="btn" data-s="close">Cancel</button>
      <button type="submit" class="btn primary">${p ? 'Save' : 'Add place'}</button>
    </div>
  </form>`;
  openSheet(html, {
    label: p ? 'Edit place' : 'Add a place',
    focus: p ? null : '#lp-name',
    onMount(el) {
      const form = el.querySelector('form'), f = form.elements;
      const err = el.querySelector('[data-s="err"]'), dup = el.querySelector('[data-s="dup"]');
      const showErr = (msg, field) => { err.textContent = msg; err.hidden = false; field && field.focus(); };
      let apart = '';
      f.name.addEventListener('input', () => { apart = ''; dup.hidden = true; err.hidden = true; });
      const save = () => {
        const name = f.name.value.replace(/\s+/g, ' ').trim();
        if (!name) return showErr('Type the name of the place.', f.name);
        const km = f.km.value.trim() ? num(f.km.value) : null;
        if (f.km.value.trim() && !(km > 0)) return showErr('Type the km as a number, like 3.5.', f.km);
        // the same place under another name?
        const twin = !p || name !== p.name ? findPlaces(name, { cfg, skip: id || '' }).find(x => !((p && p.not) || []).includes(x.ref)) : null;
        if (twin && apart !== twin.ref) {
          dup.hidden = false;
          dup.innerHTML = `<div class="findbox"><div class="dup"><b>You already have ${esc(twin.name)}.</b><span>Is “${esc(name)}” the same place?</span><div><button type="button" class="btn sm primary" data-s="same">${p ? `Yes, merge into ${esc(twin.name)}` : 'Yes, use that one'}</button><button type="button" class="btn sm" data-s="diff">No, keep it separate</button></div></div></div>`;
          dup.querySelector('[data-s="same"]').onclick = () => {
            if (p) doMerge(p.id, twin.ref);
            else { showPlace(twin.ref); if (km) setKm(HO, twin.ref, km); toast(`${twin.name} is already in your places`); }
            closeSheet();
          };
          dup.querySelector('[data-s="diff"]').onclick = () => { apart = twin.ref; dup.hidden = true; save(); };
          dup.querySelector('button').focus();
          return;
        }
        let ref = id;
        if (p) store.update(id, { name, ...(apart ? { not: [...new Set([...(p.not || []), apart])] } : {}) });
        else ref = addPlace(name, apart).id;
        if (km) setKm(HO, ref, km); else if (known) setKm(HO, ref, 0);
        toast(p ? 'Place saved' : `${name} added`);
        closeSheet();
      };
      form.addEventListener('submit', e => { e.preventDefault(); save(); });
      const del = el.querySelector('[data-s="delete"]');
      if (del) del.addEventListener('click', () => {
        const snap = store.snapshot(id);
        removePlace(id);
        closeSheet();
        toast(`${p.name} removed from the list${used ? '. Past visits keep it.' : ''}`, { actionLabel: 'Undo', action: () => store.restore(snap) });
      });
    }
  });
}

// ---------- one distance ----------
function openKmSheet(a, b) {
  const cfg = getCfg();
  const cur = kmTable(cfg).get(pairKey(a, b));
  if (!cur) return;
  const [x, y] = b === HO ? [b, a] : [a, b];
  const html = `
  <form class="tf" novalidate>
    <div class="sh-top" style="margin-bottom:0"><div><h2>Change km</h2><div class="sub">${esc(placeName(x, cfg))} and ${esc(placeName(y, cfg))}, one way</div></div><button type="button" class="ibtn" data-s="close" aria-label="Close">${icon('x')}</button></div>
    <label class="fl"><span>Km</span><input class="inp" name="km" id="km-in" inputmode="decimal" value="${cur.km}" autocomplete="off"></label>
    <p class="hint">New visits use this. Visits already saved stay as they are.</p>
    <p class="ferr" data-s="err" role="alert" hidden></p>
    <div class="sh-acts"><button type="button" class="btn danger" data-s="delete">${icon('trash')}Forget</button><span class="sp"></span><button type="button" class="btn" data-s="close">Cancel</button><button type="submit" class="btn primary">Save</button></div>
  </form>`;
  openSheet(html, {
    label: 'Change km', focus: '#km-in',
    onMount(el) {
      const form = el.querySelector('form'), err = el.querySelector('[data-s="err"]');
      form.addEventListener('submit', e => {
        e.preventDefault();
        const n = num(form.elements.km.value);
        if (!(n > 0)) { err.textContent = 'Type the km as a number, like 11.'; err.hidden = false; return; }
        setKm(a, b, n);
        toast(`${n} km saved`);
        closeSheet();
      });
      el.querySelector('[data-s="delete"]').addEventListener('click', () => { setKm(a, b, 0); closeSheet(); toast('Forgotten. You will be asked for the km next time.', { actionLabel: 'Undo', action: () => setKm(a, b, cur.km) }); });
    }
  });
}

// ---------- a branch ----------
export function openPlaceSheet(code0) {
  const cfg = getCfg();
  const has = code0 && cfg.fixed[code0];
  const v = has ? { code: code0, name: cfg.names[code0] || '', tw: cfg.fixed[code0].tw, car: cfg.fixed[code0].car } : { code: '', name: '', tw: '', car: '' };
  const html = `
  <form class="tf" novalidate>
    <div class="sh-top" style="margin-bottom:0"><div><h2>${has ? 'Edit branch' : 'Add a branch'}</h2><div class="sub">Fixed charge for a round trip from head office</div></div><button type="button" class="ibtn" data-s="close" aria-label="Close">${icon('x')}</button></div>
    <label class="fl"><span>Full name</span><input class="inp" name="name" id="pl-name" value="${esc(v.name)}" placeholder="e.g. Pottore" autocomplete="off"></label>
    <label class="fl"><span>Short code, on the printed form only</span><input class="inp" name="code" value="${esc(v.code)}" placeholder="e.g. PTR" autocomplete="off" autocapitalize="characters" maxlength="8" style="text-transform:uppercase"></label>
    <div class="grid2">
      <label class="fl"><span>Car (₹)</span><input class="inp" name="car" inputmode="decimal" value="${esc(v.car)}" placeholder="e.g. 330"></label>
      <label class="fl"><span>Two wheeler (₹)</span><input class="inp" name="tw" inputmode="decimal" value="${esc(v.tw)}" placeholder="e.g. 130"></label>
    </div>
    <p class="ferr" data-s="err" role="alert" hidden></p>
    <div class="sh-acts">
      ${has ? `<button type="button" class="btn danger" data-s="delete">${icon('trash')}Remove</button>` : ''}
      <span class="sp"></span>
      <button type="button" class="btn" data-s="close">Cancel</button>
      <button type="submit" class="btn primary">${has ? 'Save' : 'Add branch'}</button>
    </div>
  </form>`;
  openSheet(html, {
    label: has ? 'Edit branch' : 'Add a branch',
    focus: has ? null : '#pl-name',
    onMount(el) {
      const form = el.querySelector('form');
      const f = form.elements;
      const err = el.querySelector('[data-s="err"]');
      const showErr = (msg, field) => { err.textContent = msg; err.hidden = false; field && field.focus(); };
      const del = el.querySelector('[data-s="delete"]');
      if (del) del.addEventListener('click', () => {
        const cur = getCfg();
        if (Object.keys(cur.fixed).length <= 1) { showErr('Keep at least one branch.'); return; }
        const before = { fixed: cur.fixed, names: cur.names };
        const fixed = { ...cur.fixed }; delete fixed[code0];
        saveCfg({ fixed, names: { ...cur.names } });
        closeSheet();
        toast(`${v.name || code0} removed`, { actionLabel: 'Undo', action: () => saveCfg(before) });
      });
      form.addEventListener('submit', e => {
        e.preventDefault();
        const name = f.name.value.trim();
        const code = f.code.value.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
        const car = num(f.car.value), tw = num(f.tw.value);
        if (!name) return showErr('Type the full name of the branch.', f.name);
        if (code.length < 2) return showErr('Type a short code of 2 to 8 letters, as on the TE-01 form.', f.code);
        const cur = getCfg();
        if (code !== code0 && cur.fixed[code]) return showErr(`${code} is already used for ${cur.names[code] || code}.`, f.code);
        if (car === null || tw === null) return showErr('Enter both charges.', car === null ? f.car : f.tw);
        const fixed = {}, names = { ...cur.names };
        for (const k of Object.keys(cur.fixed)) fixed[k === code0 ? code : k] = k === code0 ? { tw, car } : cur.fixed[k];
        if (!has) fixed[code] = { tw, car };
        names[code] = name;
        const renamed = has && code !== code0;
        if (renamed) delete names[code0];
        saveCfg({ fixed, names });
        // saved visits and distances keep pointing at the branch
        if (renamed) renameCode(code0, code);
        toast(has ? 'Branch saved' : `${name} added`);
        closeSheet();
      });
    }
  });
}
