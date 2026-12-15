// Facilities: bank limits (CC, OD, LC, BG...) with sanction papers in one place,
// totals by type and bank, and a renewal reminder each year.
import * as store from '../store.js';
import { esc, icon, toast, openSheet, closeSheet } from '../ui.js';
import { todayYmd, addDays, addMonths, diffDays, dm, dmy, plural } from '../dates.js';
import { pageHead, empty, financeTabs } from '../components.js';
import { fmtINR, fmtShort, parseAmount, amountInput } from '../money.js';
import { syncLinked, removeLinked, undoable } from '../links.js';
import { docsHTML, mountDocs, purge, open as openDoc, fmtSize } from '../files.js';

export const FTYPES = {
  CC: ['Cash credit', 'var(--blu)', 'var(--blu-s)'],
  OD: ['Overdraft', 'var(--teal)', 'var(--teal-s)'],
  LC: ['Letter of credit', 'var(--pur)', 'var(--pur-s)'],
  BG: ['Bank guarantee', 'var(--amb)', 'var(--amb-s)'],
  WCDL: ['Working capital loan', 'var(--rose)', 'var(--rose-s)'],
  BD: ['Bill discounting', 'var(--grn)', 'var(--grn-s)'],
  OTHER: ['Other', 'var(--slate)', 'var(--slate-s)']
};
export const BANKS = ['State Bank of India', 'Federal Bank', 'South Indian Bank', 'HDFC Bank', 'ICICI Bank', 'Axis Bank', 'Canara Bank', 'Union Bank of India', 'Bank of Baroda', 'Indian Bank', 'Indian Overseas Bank', 'Kotak Mahindra Bank', 'IDBI Bank', 'CSB Bank', 'Dhanlaxmi Bank', 'ESAF Small Finance Bank', 'Kerala Gramin Bank', 'SIDBI', 'Kerala Financial Corporation', 'KSIDC', 'Tata Capital', 'Bajaj Finance'];
const REMIND_DAYS = [15, 30, 45, 60, 90];

const st = { tab: 'list' };
const typeOf = f => (FTYPES[f.type] ? f.type : 'OTHER');
const typeName = f => (typeOf(f) === 'OTHER' && f.type_other ? f.type_other : FTYPES[typeOf(f)][0]);
export const facLabel = f => `${f.bank || 'Bank'} · ${typeOf(f) === 'OTHER' ? typeName(f) : typeOf(f)}`;

export function renewalTag(f, today = todayYmd()) {
  if (!f.renewal_date) return null;
  const n = diffDays(today, f.renewal_date);
  const days = f.remind_days || 30;
  if (n < 0) return [`Renewal overdue ${-n}d`, 'var(--red)', 'var(--red-s)', 'late'];
  if (n === 0) return ['Renews today', 'var(--amb)', 'var(--amb-s)', 'soon'];
  if (n <= days) return [`Renews in ${plural(n, 'day')}`, 'var(--amb)', 'var(--amb-s)', 'soon'];
  return [`Renews ${dm(f.renewal_date)}`, 'var(--slate)', 'var(--slate-s)', 'later'];
}
const rtag = t => (t ? `<span class="dtag" style="background:${t[2]};color:${t[1]}">${esc(t[0])}</span>` : '');

export function renewalsBetween(a, b) {
  return store.list('facility').filter(f => f.renewal_date && f.renewal_date >= a && f.renewal_date <= b)
    .map(f => ({ date: f.renewal_date, rec: f, title: `${f.bank || 'Bank'} ${typeOf(f) === 'OTHER' ? typeName(f) : typeOf(f)} renewal`, sub: `Limit ${fmtShort(f.limit)}` }));
}
export const renewalsDue = (today = todayYmd()) => store.list('facility').filter(f => { const t = renewalTag(f, today); return t && t[3] !== 'later'; });

// the renewal task in My tasks, N days before the renewal date
export function syncRenewal(f) {
  if (!f.renewal_date) { syncLinked(f, 'renewal', null); return; }
  const days = f.remind_days || 30;
  syncLinked(f, 'renewal', {
    title: `Renewal: ${f.bank || 'Bank'} ${typeName(f)} (renews ${dm(f.renewal_date)})`,
    due_date: addDays(f.renewal_date, -days), due_time: '10:00', remind: 'at',
    category: 'Banking', priority: 'high',
    notes: `Limit ${fmtINR(f.limit)}. Renewal date ${dmy(f.renewal_date)}.${f.ref ? ` Sanction ref ${f.ref}.` : ''} Collect the papers and apply for renewal.`
  });
}

function totals(list) {
  const byType = {};
  let grand = 0;
  for (const f of list) {
    const k = typeOf(f);
    byType[k] = byType[k] || { sum: 0, n: 0 };
    byType[k].sum += +f.limit || 0;
    byType[k].n++;
    if (!f.is_sublimit) grand += +f.limit || 0;
  }
  return { byType, grand };
}

function facCard(f, today) {
  const [, fg, bg] = FTYPES[typeOf(f)];
  const nd = (f.documents || []).length;
  return `<button type="button" class="fcard" data-act="openFac" data-id="${f.id}">
    <span class="ftype" style="background:${bg};color:${fg}">${esc(typeOf(f) === 'OTHER' ? 'OTH' : typeOf(f))}</span>
    <span class="f-main"><b>${esc(typeName(f))}${f.is_sublimit ? ' <em>sub-limit</em>' : ''}</b><small>${esc([f.granted_date ? `Granted ${dm(f.granted_date)}` : '', f.ref || ''].filter(Boolean).join(' · ') || f.bank || '')}</small>
      <span class="f-tags">${rtag(renewalTag(f, today))}${nd ? `<span class="dtag plain">${icon('clip')}${nd}</span>` : ''}</span></span>
    <span class="f-amt">${esc(fmtShort(f.limit))}</span>
  </button>`;
}

function docsTab() {
  const recs = [...store.list('facility'), ...store.list('loan')].filter(r => (r.documents || []).length);
  if (!recs.length) return `<div style="margin-top:18px">${empty('No documents yet', 'Open a facility or loan and attach its sanction letter. Everything attached shows here in one place.')}</div>`;
  const bankOf = r => (r.kind === 'facility' ? r.bank : r.lender) || 'Other';
  const groups = new Map();
  for (const r of recs.sort((a, b) => bankOf(a).localeCompare(bankOf(b)))) { if (!groups.has(bankOf(r))) groups.set(bankOf(r), []); groups.get(bankOf(r)).push(r); }
  return [...groups.entries()].map(([bank, rs]) => `<section class="grp"><div class="grp-h">${esc(bank)}</div><div class="doc-list" style="margin-top:10px">
    ${rs.flatMap(r => (r.documents || []).map(d => `<div class="doc"><button type="button" class="doc-open" data-act="openDocAll" data-id="${r.id}" data-path="${esc(d.path)}"><span class="doc-ic">${esc(((d.name.match(/\.([a-z0-9]{1,5})$/i) || [, 'FILE'])[1]).toUpperCase())}</span><span class="doc-tx"><b>${esc(d.name)}</b><small>${esc(r.kind === 'facility' ? typeName(r) : `Term loan · ${r.name || ''}`)}${d.size ? ' · ' + fmtSize(d.size) : ''}</small></span></button><button type="button" class="ibtn" data-act="${r.kind === 'facility' ? 'openFac' : 'openLoanRec'}" data-id="${r.id}" aria-label="Open ${esc(r.kind === 'facility' ? 'facility' : 'loan')}" title="Open">${icon('right')}</button></div>`)).join('')}
  </div></section>`).join('');
}

export function render(ctx) {
  const today = ctx.today;
  const jump = sessionStorage.getItem('stardesk.factab');
  if (jump) { st.tab = jump; sessionStorage.removeItem('stardesk.factab'); }
  const all = store.list('facility');
  const { byType, grand } = totals(all);
  const banks = [...new Set(all.map(f => f.bank || 'Bank'))].sort();
  const due = renewalsDue(today).sort((a, b) => a.renewal_date.localeCompare(b.renewal_date));
  const ndocs = [...all, ...store.list('loan')].reduce((s, r) => s + (r.documents || []).length, 0);

  const tabs = `<div class="row-scroll" role="group" aria-label="Show"><button type="button" class="chip seg" data-act="tab" data-v="list" aria-pressed="${st.tab === 'list'}">Facilities <span class="n">${all.length}</span></button><button type="button" class="chip seg" data-act="tab" data-v="docs" aria-pressed="${st.tab === 'docs'}">${icon('clip')}All documents <span class="n">${ndocs}</span></button></div>`;

  let body;
  if (st.tab === 'docs') body = docsTab();
  else if (!all.length) body = `<div style="margin-top:18px">${empty('No facilities yet', 'Add each bank limit: cash credit, LC, BG and so on, with its sanction letter and renewal date.', `<button type="button" class="btn sm primary" data-act="newFac">${icon('plus')}Add a facility</button>`)}</div>`;
  else {
    const tiles = Object.keys(FTYPES).filter(k => byType[k]).map(k => { const [name, fg, bg] = FTYPES[k]; return `<div class="ttile" style="--c:${fg};--b:${bg}"><small>${k === 'OTHER' ? 'Other' : 'Total ' + k}</small><b>${esc(fmtShort(byType[k].sum))}</b><span>${esc(name)} · ${byType[k].n}</span></div>`; }).join('');
    const sub = all.some(f => f.is_sublimit) ? '<p class="hint" style="margin-top:8px">Sub-limits count in their type but not in the grand total.</p>' : '';
    const dueBox = due.length ? `<div class="alert">${icon('bell')}<div><b>${due.length === 1 ? 'A renewal is coming up' : `${due.length} renewals coming up`}</b>${due.map(f => `<button type="button" class="alert-r" data-act="openFac" data-id="${f.id}"><span>${esc(facLabel(f))}</span>${rtag(renewalTag(f, today))}</button>`).join('')}</div></div>` : '';
    const byBank = banks.map(b => {
      const fs = all.filter(f => (f.bank || 'Bank') === b).sort((x, y) => Object.keys(FTYPES).indexOf(typeOf(x)) - Object.keys(FTYPES).indexOf(typeOf(y)));
      const tot = fs.filter(f => !f.is_sublimit).reduce((s, f) => s + (+f.limit || 0), 0);
      return `<section class="grp"><div class="grp-h">${esc(b)} <span class="n">${fs.length}</span><span class="grp-amt">${esc(fmtShort(tot))}</span></div><div class="list">${fs.map(f => facCard(f, today)).join('')}</div></section>`;
    }).join('');
    body = `<div class="sumrow"><div class="ttile big"><small>Total limits</small><b>${esc(fmtShort(grand))}</b><span>${esc(fmtINR(grand))} · ${plural(banks.length, 'bank')}</span></div>${tiles}</div>${sub}${dueBox}${byBank}`;
  }

  const sub = all.length ? `${fmtShort(grand)} sanctioned · ${plural(all.length, 'facility').replace('facilitys', 'facilities')}${due.length ? ` · ${due.length} renewal${due.length > 1 ? 's' : ''} due` : ''}` : 'Bank limits, sanction letters and renewals';
  return `
  ${pageHead({ title: 'Facilities', sub, action: `<button type="button" class="hadd" data-act="newFac" aria-label="Add facility">${icon('plus')}<span class="hide-phone">Add facility</span></button>` })}
  <div class="page narrow">
    ${financeTabs('facilities')}
    <div class="tools" style="margin-top:14px">${tabs}</div>
    ${body}
  </div>`;
}

export const actions = {
  tab(el) { st.tab = el.dataset.v; return true; },
  newFac() { openFacilityForm(null); },
  openFac(el) { openFacility(el.dataset.id); },
  async openLoanRec(el) { (await import('./loans.js')).openLoan(el.dataset.id); },
  openDocAll(el) {
    const r = store.get(el.dataset.id);
    const d = r && (r.documents || []).find(x => x.path === el.dataset.path);
    if (d) openDoc(d);
  }
};

// ---------- detail ----------
const kv = (k, v) => (v ? `<div><dt>${esc(k)}</dt><dd>${v}</dd></div>` : '');

export function openFacility(id) {
  const f = store.get(id);
  if (!f) return;
  const [, fg, bg] = FTYPES[typeOf(f)];
  const html = `
  <div class="sh-top"><div class="det-h"><span class="ftype" style="background:${bg};color:${fg}">${esc(typeOf(f) === 'OTHER' ? 'OTH' : typeOf(f))}</span><div><h2>${esc(typeName(f))}</h2><div class="sub">${esc(f.bank || '')}</div></div></div><button type="button" class="ibtn" data-s="close" aria-label="Close">${icon('x')}</button></div>
  <div class="det-amt"><b>${esc(fmtINR(f.limit))}</b><span>${esc(fmtShort(f.limit))}${f.is_sublimit ? ' · sub-limit' : ''}</span></div>
  <dl class="kv">
    ${kv('Granted on', esc(dmy(f.granted_date)))}
    ${kv('Renewal date', f.renewal_date ? `${esc(dmy(f.renewal_date))} ${rtag(renewalTag(f))}` : '')}
    ${kv('Reminder', f.renewal_date ? `${f.remind_days || 30} days before, in My tasks` : '')}
    ${kv('Last renewed', esc(dmy(f.last_renewed)))}
    ${kv('Sanction ref', esc(f.ref || ''))}
  </dl>
  ${f.notes ? `<p class="det-notes">${esc(f.notes)}</p>` : ''}
  ${docsHTML(f, { title: 'Sanction letters and documents' })}
  <div class="sh-acts" style="margin-top:16px">
    <button type="button" class="btn danger" data-s="delete">${icon('trash')}Delete</button>
    <span class="sp"></span>
    ${f.renewal_date ? `<button type="button" class="btn" data-s="renewed">${icon('repeat')}Mark renewed</button>` : ''}
    <button type="button" class="btn primary" data-s="edit">${icon('pencil')}Edit</button>
  </div>`;
  openSheet(html, {
    label: typeName(f),
    onMount(el) {
      mountDocs(el, id, () => openFacility(id));
      el.querySelector('[data-s="edit"]').addEventListener('click', () => openFacilityForm(id));
      const rn = el.querySelector('[data-s="renewed"]');
      if (rn) rn.addEventListener('click', () => {
        const cur = store.get(id);
        const next = addMonths(cur.renewal_date, 12);
        const { undo } = undoable(id, () => { const r = store.update(id, { renewal_date: next, last_renewed: todayYmd() }); syncRenewal(r); });
        openFacility(id);
        toast(`Renewed · next renewal ${dmy(next)}`, { actionLabel: 'Undo', action: () => { undo(); openFacility(id); } });
      });
      el.querySelector('[data-s="delete"]').addEventListener('click', () => deleteWithFiles(id, 'Facility deleted'));
    }
  });
}

// Deletes a record (and its open linked tasks); its files go once the undo has passed.
export function deleteWithFiles(id, msg) {
  const rec = store.get(id);
  if (!rec) return;
  const { undo } = undoable(id, () => { removeLinked(rec); store.remove(id); });
  closeSheet();
  let undone = false;
  const t = setTimeout(() => { if (!undone) purge(rec); }, 7000);
  toast(msg, { actionLabel: 'Undo', action: () => { undone = true; clearTimeout(t); undo(); }, duration: 6500 });
}

// ---------- add / edit ----------
export function openFacilityForm(id) {
  const f = id ? store.get(id) : null;
  if (id && !f) return;
  const today = todayYmd();
  const v = f ? { ...f } : { bank: '', type: 'CC', type_other: '', limit: null, granted_date: '', renewal_date: '', remind_days: 30, is_sublimit: false, ref: '', notes: '' };
  const banks = [...new Set([...store.list('facility').map(x => x.bank), ...store.list('loan').map(x => x.lender), ...BANKS].filter(Boolean))];
  const html = `
  <form class="tf" novalidate>
    <div class="sh-top" style="margin-bottom:0"><h2>${f ? 'Edit facility' : 'Add a facility'}</h2><button type="button" class="ibtn" data-s="close" aria-label="Close">${icon('x')}</button></div>
    <label class="fl"><span>Bank</span><input class="inp" name="bank" id="ff-bank" list="ff-banks" value="${esc(v.bank)}" placeholder="e.g. Federal Bank" autocomplete="off"><datalist id="ff-banks">${banks.map(b => `<option value="${esc(b)}"></option>`).join('')}</datalist></label>
    <div class="fl"><span id="ff-tl">Type</span><div class="chips-row" role="radiogroup" aria-labelledby="ff-tl">${Object.entries(FTYPES).map(([k, [name]]) => `<label class="rchip"><input type="radio" name="type" value="${k}" ${typeOf(v) === k ? 'checked' : ''}><span title="${esc(name)}">${k === 'OTHER' ? 'Other' : k}</span></label>`).join('')}</div>
      <small class="hint" data-s="tname" style="margin:0">${esc(FTYPES[typeOf(v)][0])}</small></div>
    <label class="fl" data-s="otherwrap" ${typeOf(v) === 'OTHER' ? '' : 'hidden'}><span>Type of facility</span><input class="inp" name="type_other" value="${esc(v.type_other || '')}" placeholder="e.g. Packing credit, Forward contract limit" autocomplete="off"></label>
    <label class="fl"><span>Sanctioned limit (₹)</span><input class="inp" name="limit" inputmode="decimal" value="${esc(amountInput(v.limit))}" placeholder="e.g. 12 cr, 50 L or 5000000" autocomplete="off"><small class="hint amt-hint" data-s="amt" style="margin:0"></small></label>
    <label class="chk-line"><input type="checkbox" name="is_sublimit" ${v.is_sublimit ? 'checked' : ''}><span>This is a sub-limit inside another limit (not added to the grand total)</span></label>
    <div class="grid2">
      <label class="fl"><span>Granted on</span><input class="inp" type="date" name="granted_date" value="${v.granted_date || ''}"></label>
      <label class="fl"><span>Renewal date</span><input class="inp" type="date" name="renewal_date" value="${v.renewal_date || ''}"></label>
    </div>
    <label class="fl"><span>Remind me</span><select class="inp" name="remind_days">${REMIND_DAYS.map(n => `<option value="${n}" ${(v.remind_days || 30) === n ? 'selected' : ''}>${n} days before renewal</option>`).join('')}</select></label>
    <label class="fl"><span>Sanction reference</span><input class="inp" name="ref" value="${esc(v.ref || '')}" placeholder="Optional, e.g. letter number and date" autocomplete="off"></label>
    <label class="fl"><span>Notes</span><textarea class="inp" name="notes" rows="2" placeholder="Rate, margin, security, conditions…">${esc(v.notes || '')}</textarea></label>
    ${f ? '' : '<div class="note">' + icon('clip') + '<span>After saving, open the facility to attach the sanction letter.</span></div>'}
    <p class="ferr" data-s="err" role="alert" hidden></p>
    <div class="sh-acts">
      <span class="sp"></span>
      <button type="button" class="btn" data-s="${f ? 'back' : 'close'}">${f ? 'Back' : 'Cancel'}</button>
      <button type="submit" class="btn primary">${f ? 'Save' : 'Add facility'}</button>
    </div>
  </form>`;
  openSheet(html, {
    label: f ? 'Edit facility' : 'Add a facility',
    focus: f ? null : '#ff-bank',
    onMount(el) {
      const form = el.querySelector('form');
      const fe = form.elements;
      const err = el.querySelector('[data-s="err"]');
      const amt = el.querySelector('[data-s="amt"]');
      const showAmt = () => { const n = parseAmount(fe.limit.value); amt.textContent = n === null ? '' : isNaN(n) ? 'Type a number, e.g. 12 cr or 50 L' : `${fmtINR(n)}  ·  ${fmtShort(n)}`; amt.classList.toggle('red', !!fe.limit.value && isNaN(n)); };
      showAmt();
      fe.limit.addEventListener('input', showAmt);
      form.querySelectorAll('[name="type"]').forEach(r => r.addEventListener('change', () => {
        const k = (form.querySelector('[name="type"]:checked') || {}).value || 'CC';
        el.querySelector('[data-s="tname"]').textContent = FTYPES[k][0];
        el.querySelector('[data-s="otherwrap"]').hidden = k !== 'OTHER';
      }));
      fe.granted_date.addEventListener('change', () => { if (fe.granted_date.value && !fe.renewal_date.value) fe.renewal_date.value = addDays(addMonths(fe.granted_date.value, 12), -1); });
      const back = el.querySelector('[data-s="back"]');
      if (back) back.addEventListener('click', () => openFacility(id));
      form.addEventListener('submit', e => {
        e.preventDefault();
        const showErr = (msg, field) => { err.textContent = msg; err.hidden = false; field && field.focus(); };
        const limit = parseAmount(fe.limit.value);
        const fields = {
          bank: fe.bank.value.trim(), type: (form.querySelector('[name="type"]:checked') || {}).value || 'CC', type_other: fe.type_other.value.trim(),
          limit, granted_date: fe.granted_date.value || null, renewal_date: fe.renewal_date.value || null,
          remind_days: +fe.remind_days.value || 30, is_sublimit: fe.is_sublimit.checked, ref: fe.ref.value.trim(), notes: fe.notes.value.trim()
        };
        if (!fields.bank) return showErr('Type the bank name.', fe.bank);
        if (limit === null || isNaN(limit) || limit <= 0) return showErr('Type the sanctioned limit, e.g. 12 cr or 50 L.', fe.limit);
        if (fields.type === 'OTHER' && !fields.type_other) return showErr('Say what kind of facility it is.', fe.type_other);
        let r;
        if (f) { r = store.update(f.id, fields); syncRenewal(r); toast('Saved'); openFacility(f.id); return; }
        r = store.create('facility', { ...fields, documents: [], last_renewed: null });
        syncRenewal(r);
        toast(`Facility added${r.renewal_date ? ` · reminder ${r.remind_days} days before renewal` : ''}`);
        openFacility(r.id);
      });
    }
  });
}
