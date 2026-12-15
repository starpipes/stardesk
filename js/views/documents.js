// Finance › Documents: insurance, licences, agreements and anything else that ends, grouped by
// when it ends, each with a reminder before. Details are typed in; the file can be attached after.
import * as store from '../store.js';
import { esc, icon, toast, openSheet, closeSheet } from '../ui.js';
import { todayYmd, addDays, addMonths, diffDays, parseYmd, dmy, plural, MON_S } from '../dates.js';
import { pageHead, empty } from '../components.js';
import { docsHTML, mountDocs, purge } from '../files.js';
import { DOC_REMIND, DGROUPS, docGroup, docTypes, knownType } from '../documents.js';

const st = { q: '', type: 'ALL' };
const ORDER = ['expired', 'd30', 'd90', 'later', 'none'];
const pad = n => String(n).padStart(2, '0');
const sd = s => { if (!s) return ''; const d = parseYmd(s); return `${pad(d.getDate())} ${MON_S[d.getMonth()]} ${String(d.getFullYear()).slice(2)}`; };
const typeKey = d => (d.doc_type || '').trim().toLowerCase();
const nameOf = d => d.name || d.doc_type || 'Document';
const abbr = d => ((d.doc_type || 'Doc').replace(/[^A-Za-z]/g, '').slice(0, 3) || 'DOC').toUpperCase();

function validText(d) {
  if (d.no_expiry || !d.valid_to) return d.valid_from ? `From ${sd(d.valid_from)}` : 'No end date';
  return d.valid_from ? `${sd(d.valid_from)} – ${sd(d.valid_to)}` : `Until ${sd(d.valid_to)}`;
}
function leftBadge(d, today) {
  const g = docGroup(d, today);
  if (g === 'none') return '<span class="dl-none">—</span>';
  const n = diffDays(today, d.valid_to);
  const [, fg, bg] = DGROUPS[g];
  const t = n < 0 ? `${plural(-n, 'day')} ago` : n === 0 ? 'Ends today' : plural(n, 'day');
  return `<span class="dl-b" style="color:${fg};background:${bg}">${esc(t)}</span>`;
}
const filesNote = d => { const n = (d.documents || []).length; return n ? `${n === 1 ? 'One file' : n + ' files'} attached` : ''; };

export function render(ctx, tabs, attached = '') {
  const today = ctx.today;
  const all = store.list('document');
  // types as typed, one chip each (case does not matter)
  const types = new Map();
  for (const d of all) { const k = typeKey(d); if (k && !types.has(k)) types.set(k, d.doc_type.trim()); }
  if (st.type !== 'ALL' && !types.has(st.type)) st.type = 'ALL';
  const q = st.q.trim().toLowerCase();
  const shown = all.filter(d => (st.type === 'ALL' || typeKey(d) === st.type)
    && (!q || `${d.name || ''} ${d.number || ''} ${d.issuer || ''} ${d.doc_type || ''} ${d.notes || ''}`.toLowerCase().includes(q)));
  const by = Object.fromEntries(ORDER.map(k => [k, []]));
  for (const d of shown) by[docGroup(d, today)].push(d);
  for (const k of ORDER) by[k].sort((a, b) => (k === 'none' ? nameOf(a).localeCompare(nameOf(b)) : (a.valid_to || '').localeCompare(b.valid_to || '')));
  const cnt = Object.fromEntries(ORDER.map(k => [k, all.filter(d => docGroup(d, today) === k)]));

  const subHtml = all.length
    ? [plural(all.length, 'document').toUpperCase(), cnt.expired.length ? `<span class="red">${cnt.expired.length} EXPIRED</span>` : '', cnt.d30.length ? `<span class="amb">${cnt.d30.length} END IN 30 DAYS</span>` : ''].filter(Boolean).join(' · ')
    : 'INSURANCE, LICENCES, AGREEMENTS AND WHEN EACH ENDS';
  const head = pageHead({ title: 'Documents', subHtml, action: `<button type="button" class="hadd" data-act="newDoc" aria-label="Add document">${icon('plus')}<span class="hide-phone">Add document</span></button>` });
  const attachedSec = attached ? `<section class="dg-att" aria-labelledby="dg-att-h"><h2 class="sec" id="dg-att-h">Files attached to facilities and loans</h2>${attached}</section>` : '';

  if (!all.length) {
    return `${head}<div class="page">${tabs}<div class="fin-body">${empty('No documents yet', 'Add each policy, licence or agreement with the date it ends. You get a reminder before it ends, and on the day.', `<button type="button" class="btn sm primary" data-act="newDoc">${icon('plus')}Add a document</button>`)}${attachedSec}</div></div>`;
  }

  const tiles = `<div class="dg-tiles">${ORDER.map(k => {
    const [label, fg] = DGROUPS[k];
    const ds = cnt[k];
    const names = ds.slice(0, 2).map(nameOf).join(', ') + (ds.length > 2 ? ` +${ds.length - 2}` : '');
    return `<button type="button" class="dg-tile" data-act="docJump" data-g="${k}" style="--c:${fg}"${ds.length ? '' : ' disabled'}><small>${esc(label)}</small><b>${ds.length}</b><span>${esc(names || 'None')}</span></button>`;
  }).join('')}</div>`;
  const chips = [['ALL', 'All', all.length], ...[...types.entries()].sort((a, b) => a[1].localeCompare(b[1])).map(([k, l]) => [k, l, all.filter(d => typeKey(d) === k).length])]
    .map(([k, l, n]) => `<button type="button" class="chip" data-act="docType" data-v="${esc(k)}" aria-pressed="${st.type === k}">${esc(l)} <span class="n">${n}</span></button>`).join('');
  const tools = `<div class="dg-tools">
      <label class="search">${icon('search')}<span class="vh">Search documents</span><input id="doc-q" type="search" value="${esc(st.q)}" placeholder="Search name, number or issuer" autocomplete="off"></label>
      <div class="row-scroll" role="group" aria-label="Document type">${chips}</div>
    </div>`;

  const groups = ORDER.filter(k => by[k].length).map(k => {
    const [label, fg] = DGROUPS[k];
    const title = k === 'none' ? 'No expiry · no reminder' : label;
    const body = ctx.wide
      ? `<div class="dt-wrap"><table class="dt"><thead><tr><th scope="col">Document</th><th scope="col">Type</th><th scope="col">Number · issued by</th><th scope="col">Valid</th><th scope="col">Reminder</th><th scope="col" class="num">Left</th></tr></thead><tbody>
          ${by[k].map(d => `<tr data-act="openDoc" data-id="${d.id}"><td><button type="button" class="dt-name" data-act="openDoc" data-id="${d.id}">${esc(nameOf(d))}</button><small>${esc(filesNote(d) || (d.notes || '').split('\n')[0])}</small></td><td>${esc(d.doc_type || '')}</td><td>${d.number ? esc(d.number) : '<span class="dl-none">No number</span>'}${d.issuer ? `<small>${esc(d.issuer)}</small>` : ''}</td><td>${esc(validText(d))}</td><td>${d.no_expiry || !d.valid_to ? '<span class="dl-none">None</span>' : esc(`${d.remind_days || 30} days before`)}</td><td class="num">${leftBadge(d, today)}</td></tr>`).join('')}
        </tbody></table></div>`
      : `<div class="dg-cards">${by[k].map(d => `<button type="button" class="dg-card" data-act="openDoc" data-id="${d.id}"><span class="dg-ab">${esc(abbr(d))}</span><span class="dg-tx"><b>${esc(nameOf(d))}</b><small>${esc([d.doc_type, validText(d)].filter(Boolean).join(' · '))}</small></span>${leftBadge(d, today)}</button>`).join('')}</div>`;
    return `<section class="dg-grp" id="dg-${k}" aria-label="${esc(title)}"><h3 class="cp-gh" style="color:${fg}"><i style="background:${fg}"></i>${esc(title)} <span class="n">${by[k].length}</span></h3>${body}</section>`;
  }).join('');
  const nothing = shown.length ? '' : `<p class="hint" style="margin-top:16px">No documents match${q ? ` “${esc(st.q.trim())}”` : ''}.</p>`;

  return `${head}
  <div class="page">
    ${tabs}
    <div class="fin-body">${tiles}${tools}${groups}${nothing}${attachedSec}</div>
  </div>`;
}

export const actions = {
  newDoc() { openDocForm(null); },
  openDoc(el) { openDocument(el.dataset.id); },
  docType(el) { st.type = el.dataset.v; return true; },
  docJump(el) { const s = document.getElementById(`dg-${el.dataset.g}`); if (s) s.scrollIntoView({ behavior: 'smooth', block: 'start' }); }
};
export function onInput(e, ctx) {
  if (e.target.id !== 'doc-q') return;
  st.q = e.target.value;
  ctx.render();
}

// ---------- detail ----------
const kv = (k, v) => (v ? `<div><dt>${esc(k)}</dt><dd>${v}</dd></div>` : '');

export function openDocument(id) {
  const d = store.get(id);
  if (!d) return;
  const today = todayYmd();
  const g = docGroup(d, today);
  const [, fg, bg] = DGROUPS[g];
  const html = `
  <div class="sh-top"><div class="det-h"><span class="ftype" style="background:${bg};color:${fg}">${esc(abbr(d))}</span><div><h2>${esc(nameOf(d))}</h2><div class="sub">${esc([d.doc_type, d.issuer].filter(Boolean).join(' · '))}</div></div></div><button type="button" class="ibtn" data-s="close" aria-label="Close">${icon('x')}</button></div>
  <dl class="kv">
    ${kv('Number', esc(d.number || ''))}
    ${kv('Issued by', esc(d.issuer || ''))}
    ${kv('Valid from', esc(dmy(d.valid_from)))}
    ${kv('Ends on', d.no_expiry || !d.valid_to ? 'No expiry' : `${esc(dmy(d.valid_to))} ${leftBadge(d, today)}`)}
    ${kv('Reminder', d.no_expiry || !d.valid_to ? 'None' : `${d.remind_days || 30} days before it ends, and on the day`)}
  </dl>
  ${d.notes ? `<p class="det-notes">${esc(d.notes)}</p>` : ''}
  ${docsHTML(d, { title: 'The document', hint: 'No file yet. Attach the PDF or a photo of it.' })}
  <div class="sh-acts" style="margin-top:16px">
    <button type="button" class="btn danger" data-s="delete">${icon('trash')}Delete</button>
    <span class="sp"></span>
    ${!d.no_expiry && d.valid_to ? `<button type="button" class="btn" data-s="renew">${icon('repeat')}Renewed</button>` : ''}
    <button type="button" class="btn primary" data-s="edit">${icon('pencil')}Edit</button>
  </div>`;
  openSheet(html, {
    label: nameOf(d),
    onMount(el) {
      mountDocs(el, id, () => openDocument(id));
      el.querySelector('[data-s="edit"]').addEventListener('click', () => openDocForm(id));
      const rn = el.querySelector('[data-s="renew"]');
      if (rn) rn.addEventListener('click', () => openDocForm(id, { renew: true }));
      el.querySelector('[data-s="delete"]').addEventListener('click', () => {
        const snap = store.snapshot(id);
        const rec = store.get(id);
        store.remove(id);
        closeSheet();
        let undone = false;
        const t = setTimeout(() => { if (!undone) purge(rec); }, 7000);
        toast('Document deleted', { actionLabel: 'Undo', action: () => { undone = true; clearTimeout(t); store.restore(snap); }, duration: 6500 });
      });
    }
  });
}

// The next period after a renewal: same length as the last one.
function nextPeriod(d) {
  const from = addDays(d.valid_to, 1);
  if (d.valid_from) {
    for (let k = 1; k <= 120; k++) if (addDays(addMonths(d.valid_from, k), -1) === d.valid_to) return [from, addDays(addMonths(from, k), -1)];
    return [from, addDays(from, diffDays(d.valid_from, d.valid_to))];
  }
  return [from, addDays(addMonths(from, 12), -1)];
}

// ---------- add / edit ----------
export function openDocForm(id, { renew = false } = {}) {
  const d = id ? store.get(id) : null;
  if (id && !d) return;
  const v = d ? { ...d } : { doc_type: '', name: '', number: '', issuer: '', valid_from: '', valid_to: '', no_expiry: false, remind_days: 30, notes: '' };
  if (renew && d && d.valid_to) [v.valid_from, v.valid_to] = nextPeriod(d);
  const types = docTypes();
  const html = `
  <form class="tf" novalidate>
    <div class="sh-top" style="margin-bottom:0"><h2>${renew ? 'Renewed' : d ? 'Edit document' : 'Add document'}</h2><button type="button" class="ibtn" data-s="close" aria-label="Close">${icon('x')}</button></div>
    ${renew ? `<div class="note" style="margin-top:0">${icon('repeat')}<span>The new dates are filled in from the last period. Check them, and the new number if it changed.</span></div>` : ''}
    <div class="fl"><label class="fl-l" for="df-type">Document type</label><input class="inp" id="df-type" name="doc_type" value="${esc(v.doc_type || '')}" placeholder="Type any kind, like Trade licence" autocomplete="off">
      <div class="row-scroll df-types" role="group" aria-label="Types to pick from">${types.map(([t]) => `<button type="button" class="chip sm" data-s="type" data-v="${esc(t)}" aria-pressed="false">${esc(t)}</button>`).join('')}</div>
      <small class="hint" data-s="thint" style="margin:0"></small></div>
    <label class="fl"><span>Name</span><input class="inp" name="name" value="${esc(v.name || '')}" placeholder="e.g. Fire policy · Factory" autocomplete="off"></label>
    <div class="grid2">
      <label class="fl"><span>Policy or certificate no.</span><input class="inp" name="number" value="${esc(v.number || '')}" placeholder="Optional" autocomplete="off"></label>
      <label class="fl"><span>Issued by</span><input class="inp" name="issuer" value="${esc(v.issuer || '')}" placeholder="Optional" autocomplete="off"></label>
    </div>
    <div class="grid2">
      <label class="fl"><span>Valid from</span><input class="inp" type="date" name="valid_from" value="${esc(v.valid_from || '')}"></label>
      <label class="fl" data-s="tow"><span>Valid to</span><input class="inp" type="date" name="valid_to" value="${esc(v.valid_to || '')}"></label>
    </div>
    <div class="fl" data-s="remw"><span id="df-r">Remind me before it ends</span><div class="chips-row" role="radiogroup" aria-labelledby="df-r">${DOC_REMIND.map(n => `<label class="rchip"><input type="radio" name="remind_days" value="${n}" ${+(v.remind_days || 30) === n ? 'checked' : ''}><span>${n} days</span></label>`).join('')}</div>
      <small class="hint" data-s="rhint" style="margin:0"></small></div>
    <label class="chk-line"><input type="checkbox" name="no_expiry" ${v.no_expiry ? 'checked' : ''}><span>This document has no expiry date. Just keep it.</span></label>
    <label class="fl"><span>Notes</span><textarea class="inp" name="notes" rows="2" placeholder="Optional, e.g. sum insured, agent, where the original is kept">${esc(v.notes || '')}</textarea></label>
    ${d ? '' : `<div class="note">${icon('clip')}<span>After saving, you can attach the PDF or a photo of it.</span></div>`}
    <p class="ferr" data-s="err" role="alert" hidden></p>
    <div class="sh-acts">
      <span class="sp"></span>
      <button type="button" class="btn" data-s="${d ? 'back' : 'close'}">${d ? 'Back' : 'Cancel'}</button>
      <button type="submit" class="btn primary">${icon('check')}${d ? 'Save' : 'Save document'}</button>
    </div>
  </form>`;
  openSheet(html, {
    label: d ? 'Edit document' : 'Add document',
    focus: d ? null : '#df-type',
    onMount(el) {
      const form = el.querySelector('form');
      const fe = form.elements;
      const err = el.querySelector('[data-s="err"]');
      const rem = () => +((form.querySelector('[name="remind_days"]:checked') || {}).value || 30);
      const setRem = n => { const r = form.querySelector(`[name="remind_days"][value="${n}"]`); if (r) r.checked = true; };
      const showType = () => {
        const k = knownType(fe.doc_type.value);
        const t = fe.doc_type.value.trim();
        el.querySelectorAll('[data-s="type"]').forEach(b => b.setAttribute('aria-pressed', String(!!k && b.dataset.v.toLowerCase() === k[0].toLowerCase())));
        el.querySelector('[data-s="thint"]').textContent = !t ? 'Pick one, or type your own.' : k ? (k[2] ? `Used before. Its reminder, ${k[1]} days, is filled in for you.` : `Its usual reminder, ${k[1]} days, is filled in for you.`) : 'New type. It will be offered next time, with the reminder you pick now.';
      };
      const showRem = () => {
        const none = fe.no_expiry.checked;
        el.querySelector('[data-s="tow"]').hidden = none;
        el.querySelector('[data-s="remw"]').hidden = none;
        const to = fe.valid_to.value;
        el.querySelector('[data-s="rhint"]').textContent = to ? `Reminder on ${dmy(addDays(to, -rem()))}, and again on ${dmy(to)}, the day it ends.` : 'Reminder before it ends, and again on the day it ends.';
      };
      showType(); showRem();
      el.querySelectorAll('[data-s="type"]').forEach(b => b.addEventListener('click', () => {
        fe.doc_type.value = b.dataset.v;
        const k = knownType(b.dataset.v);
        if (k) setRem(k[1]);
        showType(); showRem();
      }));
      fe.doc_type.addEventListener('input', () => { const k = knownType(fe.doc_type.value); if (k && !d) setRem(k[1]); showType(); showRem(); });
      form.querySelectorAll('[name="remind_days"]').forEach(r => r.addEventListener('change', showRem));
      fe.valid_to.addEventListener('change', showRem);
      fe.no_expiry.addEventListener('change', showRem);
      // a one-year paper is the usual: fill the end date when only the start is known
      fe.valid_from.addEventListener('change', () => { if (fe.valid_from.value && !fe.valid_to.value && !fe.no_expiry.checked) { fe.valid_to.value = addDays(addMonths(fe.valid_from.value, 12), -1); showRem(); } });
      const back = el.querySelector('[data-s="back"]');
      if (back) back.addEventListener('click', () => openDocument(id));
      form.addEventListener('submit', e => {
        e.preventDefault();
        const showErr = (msg, field) => { err.textContent = msg; err.hidden = false; if (field) field.focus(); };
        const fields = {
          doc_type: fe.doc_type.value.trim(), name: fe.name.value.trim(), number: fe.number.value.trim(), issuer: fe.issuer.value.trim(),
          valid_from: fe.valid_from.value || null, valid_to: fe.no_expiry.checked ? null : (fe.valid_to.value || null),
          no_expiry: fe.no_expiry.checked, remind_days: rem(), notes: fe.notes.value.trim()
        };
        if (!fields.doc_type) return showErr('Say what kind of document it is, e.g. Insurance.', fe.doc_type);
        if (!fields.name) return showErr('Give it a name, e.g. Fire policy · Factory.', fe.name);
        if (!fields.no_expiry && !fields.valid_to) return showErr('Enter the date it ends, or tick “no expiry date”.', fe.valid_to);
        if (fields.valid_from && fields.valid_to && fields.valid_to < fields.valid_from) return showErr('The end date is before the start date.', fe.valid_to);
        if (d) {
          store.update(d.id, fields);
          toast(renew ? `Renewed · ends ${dmy(fields.valid_to)}` : 'Saved');
          openDocument(d.id);
          return;
        }
        const r = store.create('document', { ...fields, documents: [] });
        toast(r.no_expiry ? 'Document added' : `Document added · reminder on ${dmy(addDays(r.valid_to, -r.remind_days))}`);
        openDocument(r.id);
      });
    }
  });
}
