// Visits & claims: log branch visits as they happen; each month becomes a
// TE-01 travel expense claim, printed on A4 landscape (PDF) or saved to Excel.
import * as store from '../store.js';
import { esc, icon, toast, openSheet, closeSheet } from '../ui.js';
import { todayYmd, addDays, addMonths, parseYmd, dm, dmy, dmyNum, fmtDate, fmtTime, plural, combine, dowOf, DOW_S, MON_S, MON_L } from '../dates.js';
import { pageHead, empty, setClaimInfo } from '../components.js';
import { setDone } from '../tasks.js';
import { loadXLSX } from '../xlsx.js';
import { pickerHTML, setPickerValue } from '../picker.js';

// ---------- rules from form TE-01 ----------
export const MODES = ['Car', 'Two Wheeler', 'Bus', 'Train', 'Auto', 'Taxi', 'Flight'];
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
const HO = 'Head office';
const isHO = s => /^head\s*off/i.test(s || '') || /^HO$/i.test(s || '');
// The app shows full names; the short code is used only on the printed TE-01 form.
export const placeName = (code, cfg = getCfg()) => (isHO(code) ? HO : cfg.names[String(code || '').toUpperCase()] || code);
export const placeList = (cfg = getCfg()) => Object.keys(cfg.fixed).map(code => ({ code, name: cfg.names[code] || code, tw: cfg.fixed[code].tw, car: cfg.fixed[code].car }));
export function saveCfg(patch) {
  const cur = getCfg();
  const fields = { name: cur.name, dept: cur.dept, company: cur.company, address: cur.address || '', perkm: cur.perkm, fixed: cur.fixed, names: cur.names, ...patch };
  if (store.get(CFG_ID)) store.update(CFG_ID, fields); else store.create('claimcfg', fields, { id: CFG_ID });
}

// Same calculation as the TE-01 sheet.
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
const figures = v => (v.amount !== undefined && v.amount !== null ? { rate: v.calc_rate ?? null, amount: +v.amount || 0, isFixed: !!v.is_fixed, isActual: !!v.is_actual } : calc(v));
const rupees = n => (+n || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const money0 = n => '₹' + (+n || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 });

export function visitTitle(v, cfg = getCfg()) {
  const name = s => placeName(s, cfg);
  if (isHO(v.from) && v.to) return `Visit · ${name(v.to)}${v.rt ? ' (R/T)' : ''}`;
  if (isHO(v.to) && v.from) return `Visit · ${name(v.from)}${v.rt ? ' (R/T)' : ''}`;
  return `${name(v.from || '?')} → ${name(v.to || '?')}`;
}

const claimId = m => store.list('claim').find(c => c.month === m);
const monthLabel = m => { const d = parseYmd(`${m}-01`); return `${MON_L[d.getMonth()]} ${d.getFullYear()}`; };
const visitsIn = m => store.list('visit').filter(v => (v.date || '').slice(0, 7) === m).sort((a, b) => a.date.localeCompare(b.date) || (a.created_at || '').localeCompare(b.created_at || ''));
const STATUS = { draft: ['Not submitted', 'var(--slate)', 'var(--slate-s)'], submitted: ['Submitted', 'var(--amb)', 'var(--amb-s)'], paid: ['Paid', 'var(--grn)', 'var(--grn-s)'] };

const st = { month: null, preview: false };

// ---------- the monthly to-do: submit last month's claim ----------
// On the 1st of each month a to-do at 9:30 AM asks to submit last month's claim to accounts.
// A Sunday or holiday moves it to the next working day; Saturday is a working day.
// Its id comes from the month, so the phone and the laptop share one. Mark submitted ticks it off.
export const CLAIM_TIME = '09:30';
const todoId = dueMonth => store.stableId('c1a10d00', dueMonth);
export function workingDayFrom(d) {
  const hol = new Set(store.list('holiday').map(h => h.date));
  let x = d;
  for (let i = 0; i < 21 && (dowOf(x) === 0 || hol.has(x)); i++) x = addDays(x, 1);
  return x;
}
export const claimTodoFor = m => store.list('task').find(t => t.link && t.link.kind === 'claim' && t.link.month === m) || null;
const remindAt = d => { const at = combine(d, CLAIM_TIME); return at.getTime() > Date.now() ? at.toISOString() : null; };

export function syncClaimTodo(today = todayYmd()) {
  for (const n of [0, 1]) {
    const dueMonth = addMonths(`${today.slice(0, 7)}-01`, n, 1).slice(0, 7);
    const claimMonth = addMonths(`${dueMonth}-01`, -1, 1).slice(0, 7);
    const due = workingDayFrom(`${dueMonth}-01`);
    const id = todoId(dueMonth);
    if (!store.has(id)) {
      if (due < today) continue;
      const c = claimId(claimMonth);
      if (c && c.status !== 'draft') continue;
      store.create('task', {
        title: `Submit ${MON_L[parseYmd(`${claimMonth}-01`).getMonth()]} travel claim to accounts`, notes: '',
        due_date: due, due_time: CLAIM_TIME, remind: 'at', remind_at: remindAt(due), priority: null, category: '', repeat: 'none',
        link: { kind: 'claim', month: claimMonth }, auto_date: due, done: false
      }, { id });
      continue;
    }
    // holidays added later can move it, unless you moved it yourself
    const t = store.get(id);
    if (t && !t.done && t.auto_date && t.due_date === t.auto_date && t.auto_date !== due && t.remind !== 'custom') {
      store.update(id, { due_date: due, auto_date: due, remind_at: remindAt(due) });
    }
  }
}

// Mark a month's claim submitted, and tick its to-do. Returns an undo function.
export function markSubmitted(m) {
  const c = claimRec(m);
  const snap = store.snapshot(c.id);
  const t = claimTodoFor(m);
  const tsnap = t ? store.snapshot(t.id) : null;
  store.update(c.id, { status: 'submitted', submitted_on: todayYmd(), paid_on: null });
  if (t && !t.done) setDone(t.id, true);
  return () => { if (tsnap) store.restore(tsnap); store.restore(snap); };
}

// The line under the to-do: "Claims · ₹690 · 2 visits"
setClaimInfo(m => {
  const vs = visitsIn(m);
  if (!vs.length) return 'Claims · no visits yet';
  return `Claims · ${money0(vs.reduce((s, v) => s + figures(v).amount, 0))} · ${plural(vs.length, 'visit')}`;
});
export function showMonth(m) { st.month = m; st.preview = false; }

// ---------- the page ----------
function frequentTrips() {
  const seen = new Map();
  for (const v of store.list('visit')) {
    const k = `${v.from}|${v.to}|${v.mode}|${v.rt ? 1 : 0}`;
    const e = seen.get(k) || { n: 0, v, last: '' };
    e.n++; if ((v.date || '') > e.last) { e.last = v.date; e.v = v; }
    seen.set(k, e);
  }
  return [...seen.values()].sort((a, b) => b.n - a.n || b.last.localeCompare(a.last)).slice(0, 4).map(e => e.v);
}

function visitRow(v) {
  const f = figures(v);
  const d = parseYmd(v.date);
  return `<button type="button" class="vrow" data-act="openVisit" data-id="${v.id}">
    <span class="hl-d"><b>${d.getDate()}</b><small>${DOW_S[d.getDay()]}</small></span>
    <span class="v-tx"><b>${esc(visitTitle(v))}</b><small>${esc([v.mode, f.isFixed ? 'fixed charge' : f.isActual ? 'actual cost' : (v.km ? `${v.km} km × ₹${f.rate}` : ''), v.purpose].filter(Boolean).join(' · '))}</small></span>
    <span class="v-amt">${esc(money0(f.amount))}</span>
  </button>`;
}

export function render(ctx) {
  const today = ctx.today;
  if (!st.month) st.month = today.slice(0, 7);
  const m = st.month;
  if (st.preview) return previewPage(ctx);
  const visits = visitsIn(m);
  const total = visits.reduce((s, v) => s + figures(v).amount, 0);
  const km = visits.reduce((s, v) => s + (figures(v).isFixed || figures(v).isActual ? 0 : (+v.km || 0)), 0);
  const claim = claimId(m);
  const status = (claim && claim.status) || 'draft';
  const [sl, sfg, sbg] = STATUS[status];
  const trips = frequentTrips();
  const todo0 = claimTodoFor(m);
  const todo = todo0 && !todo0.done ? todo0 : null;

  const monthNav = `<div class="wk-head">
      <span class="wk-title cal-title">${monthLabel(m)}</span>
      <span class="wk-nav">
        ${m !== today.slice(0, 7) ? '<button type="button" class="btn sm" data-act="thisMonth">This month</button>' : ''}
        <button type="button" class="ibtn" data-act="month" data-n="-1" aria-label="Previous month">${icon('left')}</button>
        <button type="button" class="ibtn" data-act="month" data-n="1" aria-label="Next month">${icon('right')}</button>
      </span></div>`;

  const quick = trips.length ? `<div class="row-scroll" role="group" aria-label="Add a usual trip" style="margin-top:12px">${trips.map(v => `<button type="button" class="chip dashed" data-act="quickTrip" data-id="${v.id}">${icon('plus')}${esc(visitTitle(v).replace('Visit · ', ''))} · ${esc(v.mode === 'Two Wheeler' ? '2W' : v.mode)}</button>`).join('')}</div>` : '';

  const body = visits.length
    ? `<div class="list" style="margin-top:14px">${visits.map(visitRow).join('')}</div>`
    : `<div style="margin-top:14px">${empty(`No visits in ${monthLabel(m)}`, 'Add each branch visit on the day. At month end the TE-01 claim is ready to print.', `<button type="button" class="btn sm primary" data-act="newVisit">${icon('plus')}Add a visit</button>`)}</div>`;

  // claim history: months with visits
  const months = [...new Set(store.list('visit').map(v => (v.date || '').slice(0, 7)).filter(Boolean))].sort().reverse().slice(0, 12);
  const history = months.length > 1 || (months.length === 1 && months[0] !== m) ? `<section class="side-card" aria-labelledby="ch-h">
      <div class="sh"><h2 id="ch-h">Claims by month</h2></div>
      <div class="hl">${months.map(mm => { const vs = visitsIn(mm); const t = vs.reduce((s, v) => s + figures(v).amount, 0); const c = claimId(mm); const s2 = STATUS[(c && c.status) || 'draft']; return `<button type="button" class="hl-r" data-act="goMonth" data-m="${mm}" ${mm === m ? 'aria-current="true"' : ''}><span class="hl-t"><b>${esc(monthLabel(mm))}</b><small>${plural(vs.length, 'visit')}</small></span><span class="ch-amt"><b>${esc(money0(t))}</b><span class="dtag" style="background:${s2[2]};color:${s2[1]}">${s2[0]}</span></span></button>`; }).join('')}</div>
    </section>` : '';

  const statusCard = `<section class="side-card claim-card" aria-labelledby="cl-h">
      <div class="sh"><h2 id="cl-h">Claim for ${esc(MON_S[parseYmd(`${m}-01`).getMonth()])}</h2><span class="dtag" style="background:${sbg};color:${sfg}">${sl}${claim && claim.submitted_on && status === 'submitted' ? ' ' + esc(dm(claim.submitted_on)) : ''}${claim && claim.paid_on && status === 'paid' ? ' ' + esc(dm(claim.paid_on)) : ''}</span></div>
      <div class="big-n">${esc(money0(total))}<small>${plural(visits.length, 'visit')}${km ? ` · ${km} km` : ''}</small></div>
      ${todo && status === 'draft' ? `<button type="button" class="claim-todo" data-act="edit" data-id="${todo.id}">${icon('bell')}<span><b>To-do on ${esc(fmtDate(todo.due_date))}${todo.due_time ? `, ${esc(fmtTime(todo.due_time))}` : ''}</b><small>Submit to accounts</small></span></button>` : ''}
      <div class="acts-l" style="margin-top:14px">
        <button type="button" class="btn primary" data-act="preview" ${visits.length ? '' : 'disabled'}>${icon('receipt')}TE-01 claim form</button>
        ${visits.length && status === 'draft' ? '<button type="button" class="btn" data-act="setStatus" data-v="submitted">Mark submitted</button>' : ''}
        ${status === 'submitted' ? '<button type="button" class="btn" data-act="setStatus" data-v="paid">Mark paid</button>' : ''}
        ${status !== 'draft' ? '<button type="button" class="btn ghost sm" data-act="setStatus" data-v="draft">Undo status</button>' : ''}
      </div>
      <p class="hint" style="margin-top:10px">${todo && status === 'draft' ? 'Mark submitted also ticks the to-do. ' : ''}Print or save as PDF on A4 landscape, or download Excel.</p>
    </section>`;

  return `
  ${pageHead({ title: 'Visits & claims', sub: `${monthLabel(m)} · ${plural(visits.length, 'visit')} · ${money0(total)}`, action: `<button type="button" class="hadd" data-act="newVisit" aria-label="Add visit">${icon('plus')}<span class="hide-phone">Add visit</span></button>` })}
  <div class="page">
    <div class="cols">
      <div class="stack">
        <section aria-label="Visits">${monthNav}${quick}${body}</section>
      </div>
      <div class="stack">
        ${statusCard}
        ${history}
      </div>
    </div>
  </div>`;
}

// ---------- TE-01 sheet ----------
export function sheetHTML(m, cfg = getCfg()) {
  const visits = visitsIn(m);
  const claim = claimId(m);
  const lastDay = addDays(addMonths(`${m}-01`, 1, 1), -1);
  const claimDate = (claim && claim.claim_date) || (todayYmd() < lastDay && todayYmd().slice(0, 7) === m ? todayYmd() : lastDay);
  const rows = visits.map((v, i) => {
    const f = figures(v);
    const kmTxt = f.isFixed || f.isActual ? 'NA' : (v.km || '');
    return `<div class="te-cols te-row"><div class="te-sl">${String(i + 1).padStart(2, '0')}</div><div class="te-c te-mono te-sm">${esc(dmyNum(v.date))}</div><div class="te-c">${esc(v.from || '')}</div><div class="te-c">${esc(v.to || '')}</div><div class="te-c">${esc(v.mode || '')}</div><div class="te-c">${esc(v.purpose || '')}</div><div class="te-rt">${v.rt ? '✓' : ''}</div><div class="te-c te-num${kmTxt === 'NA' ? ' te-na' : ''}">${esc(String(kmTxt))}</div><div class="te-c te-num${f.isFixed ? ' te-fx' : ''}">${f.isActual ? '' : esc(f.rate ? String(f.rate) : '')}</div><div class="te-amt">${f.amount ? rupees(f.amount) : ''}</div></div>`;
  });
  for (let i = rows.length; i < 5; i++) rows.push(`<div class="te-cols te-row"><div class="te-sl">${String(i + 1).padStart(2, '0')}</div><div class="te-c"></div><div class="te-c"></div><div class="te-c"></div><div class="te-c"></div><div class="te-c"></div><div class="te-rt"></div><div class="te-c"></div><div class="te-c"></div><div class="te-amt"></div></div>`);
  const total = visits.reduce((s, v) => s + figures(v).amount, 0);
  const codes = Object.keys(cfg.fixed);
  const grid = `<div class="te-fixed" style="grid-template-columns:repeat(${codes.length + 1},1fr)"><div class="k h">BRANCH</div>${codes.map(c => `<div class="h">${esc(c)}</div>`).join('')}<div class="k t">2-WHEELER</div>${codes.map(c => `<div class="t">${esc(cfg.fixed[c].tw)}</div>`).join('')}<div class="k t">CAR</div>${codes.map(c => `<div class="t">${esc(cfg.fixed[c].car)}</div>`).join('')}</div>`;
  return `<div class="te01">
    <div class="te-head"><div class="te-logo"><img src="icons/logo.png" alt="Star"></div><div class="te-title"><b>Travel Expense Claim</b><span>Reimbursement of official travel</span></div><div class="te-form"><small>Form</small><strong>TE-01</strong></div></div>
    <div class="te-meta"><div><label>Date</label><span class="te-mono">${esc(dmyNum(claimDate))}</span></div><div><label>Name</label><span>${esc(cfg.name)}</span></div><div><label>Dept</label><span>${esc(cfg.dept)}</span></div></div>
    <div class="te-cols te-hd"><div class="c">Sl</div><div>Date</div><div>From</div><div>To</div><div>Mode</div><div>Purpose of journey</div><div class="c">R/T</div><div class="r">Km</div><div class="r">Rate</div><div class="r">Sub total</div></div>
    ${rows.join('')}
    <div class="te-total"><div>Total claimed (₹)</div><div>${rupees(total)}</div></div>
    <div class="te-sign"><div><div class="te-rule">Authorised signature</div></div><div><div class="te-rule">Employee signature</div></div></div>
    <div class="te-ref"><h4>Rate reference</h4><div class="te-rates"><div><span>Car</span><span>₹${rupees(cfg.perkm['Car'])} / km</span></div><div><span>Two wheeler</span><span>₹${rupees(cfg.perkm['Two Wheeler'])} / km</span></div></div><div class="te-subh">Fixed charges — branch ⇄ head office visit</div>${grid}</div>
  </div>`;
}

function loadSheetFonts() {
  if (document.getElementById('te-fonts')) return;
  const l = document.createElement('link');
  l.id = 'te-fonts'; l.rel = 'stylesheet';
  l.href = 'https://fonts.googleapis.com/css2?family=Libre+Franklin:wght@400;500;600;700&family=IBM+Plex+Mono:wght@400;500;600&display=swap';
  document.head.appendChild(l);
}

function previewPage(ctx) {
  const m = st.month;
  const claim = claimId(m);
  const lastDay = addDays(addMonths(`${m}-01`, 1, 1), -1);
  const cd = (claim && claim.claim_date) || (todayYmd().slice(0, 7) === m ? todayYmd() : lastDay);
  return `
  ${pageHead({ title: 'TE-01 claim form', sub: `${monthLabel(m)} · ${plural(visitsIn(m).length, 'visit')}` })}
  <div class="page">
    <div class="te-bar">
      <button type="button" class="btn" data-act="closePreview">${icon('left')}Back</button>
      <label class="fl te-date"><span>Claim date</span><input class="inp" type="date" id="cl-date" value="${cd}"></label>
      <span class="sp"></span>
      <button type="button" class="btn" data-act="excel">${icon('sheet')}Excel</button>
      <button type="button" class="btn primary" data-act="print">${icon('print')}Print / PDF</button>
    </div>
    <p class="hint" style="margin:10px 0 12px">For a PDF, press Print / PDF and choose <b>Save as PDF</b>. The page is set to A4 landscape and fits on one sheet.</p>
    <div class="te-wrap" id="te-wrap">${sheetHTML(m)}</div>
  </div>`;
}

let fitBound = false;
function fitPreview() {
  const wrap = document.getElementById('te-wrap');
  const sheet = wrap && wrap.querySelector('.te01');
  if (!sheet) return;
  sheet.style.zoom = String(Math.min(1, wrap.clientWidth / 1030));
}

// leaving Visits & claims closes the claim form, so coming back shows the month again
export function leave() { st.preview = false; }

export function mount() {
  if (!st.preview) return;
  loadSheetFonts();
  fitPreview();
  if (!fitBound) { fitBound = true; window.addEventListener('resize', fitPreview); }
}

async function printSheet() {
  let root = document.getElementById('print-root');
  if (!root) { root = document.createElement('div'); root.id = 'print-root'; document.body.appendChild(root); }
  root.innerHTML = sheetHTML(st.month);
  const sheet = root.querySelector('.te01');
  const img = sheet.querySelector('img');
  try { if (img && img.decode) await img.decode(); } catch { /* print anyway */ }
  try { await document.fonts.ready; } catch { /* ignore */ }
  const style = document.createElement('style');
  style.textContent = '@page { size: A4 landscape; margin: 0; }';
  document.head.appendChild(style);
  document.body.classList.add('printing');
  // fit onto one A4 landscape page (1123 × 794 px less 8 mm margins)
  const h = sheet.offsetHeight;
  sheet.style.zoom = String(Math.min(1, 1055 / 1030, 720 / h));
  const done = () => { document.body.classList.remove('printing'); style.remove(); root.innerHTML = ''; window.removeEventListener('afterprint', done); };
  window.addEventListener('afterprint', done);
  window.print();
  setTimeout(() => { if (document.body.classList.contains('printing') && !window.matchMedia('print').matches) done(); }, 60000);
}

async function downloadExcel() {
  const m = st.month;
  const cfg = getCfg();
  const visits = visitsIn(m);
  const claim = claimId(m);
  toast('Preparing the Excel file…');
  let XLSX;
  try { XLSX = await loadXLSX(); } catch (e) { toast(e.message || 'Excel could not load. Check the internet connection.', { duration: 6000 }); return; }
  const lastDay = addDays(addMonths(`${m}-01`, 1, 1), -1);
  const cd = (claim && claim.claim_date) || (todayYmd().slice(0, 7) === m ? todayYmd() : lastDay);
  const n = visits.length;
  const aoa = [
    [cfg.company], [cfg.address || ''], ['TRAVEL EXPENSE CLAIM FORM'], [],
    ['DATE', dmyNum(cd), '', 'NAME', cfg.name, '', 'DEPARTMENT', cfg.dept], [],
    ['Sl No.', 'Date', 'Journey From', 'Journey To', 'Mode of Journey', 'Purpose of Journey', 'Km', 'Rate', 'Sub Total']
  ];
  const top = aoa.length;
  visits.forEach((v, i) => {
    const f = figures(v);
    const km = (f.isActual || f.isFixed || v.km === '' || v.km === null || v.km === undefined) ? '' : Number(v.km);
    aoa.push([i + 1, dmyNum(v.date), v.from || '', v.to || '', v.mode || '', v.purpose || '', km, f.isActual || !f.rate ? '' : Number(f.rate), null]);
  });
  aoa.push([null, null, null, null, null, 'TOTAL', null, null, null]);
  aoa.push([]); aoa.push(['NOTE:']);
  aoa.push([`Kilometre charges — Car ₹${cfg.perkm['Car']}/km, Two Wheeler ₹${cfg.perkm['Two Wheeler']}/km`]);
  aoa.push(['Fixed charges for branch visit:']);
  const codes = Object.keys(cfg.fixed);
  aoa.push(['Branch'].concat(codes));
  aoa.push(['Two Wheeler'].concat(codes.map(k => cfg.fixed[k].tw)));
  aoa.push(['Car'].concat(codes.map(k => cfg.fixed[k].car)));
  const ws = XLSX.utils.aoa_to_sheet(aoa);
  for (let i = 0; i < n; i++) {
    const row = top + i + 1, f = figures(visits[i]);
    ws['I' + row] = f.isActual ? { t: 'n', v: f.amount || 0 }
      : { t: 'n', f: 'IF(AND(G' + row + '<>"",H' + row + '<>""),G' + row + '*H' + row + ',IF(H' + row + '<>"",H' + row + ',0))', v: f.amount || 0 };
  }
  ws['I' + (top + n + 1)] = { t: 'n', f: 'SUM(I' + (top + 1) + ':I' + (top + Math.max(n, 1)) + ')', v: visits.reduce((s, v) => s + figures(v).amount, 0) };
  ws['!cols'] = [{ wch: 6 }, { wch: 12 }, { wch: 14 }, { wch: 14 }, { wch: 14 }, { wch: 30 }, { wch: 8 }, { wch: 9 }, { wch: 12 }];
  ws['!merges'] = [{ s: { r: 2, c: 0 }, e: { r: 2, c: 8 } }];
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Travel Claim');
  XLSX.writeFile(wb, `travel-expense-claim-${m}.xlsx`);
  toast('Excel file saved to your downloads');
}

function claimRec(m) {
  return claimId(m) || store.create('claim', { month: m, status: 'draft', claim_date: null, submitted_on: null, paid_on: null }, { silent: true });
}

export const actions = {
  month(el) { st.month = addMonths(`${st.month}-01`, +el.dataset.n, 1).slice(0, 7); return true; },
  thisMonth() { st.month = todayYmd().slice(0, 7); return true; },
  goMonth(el) { st.month = el.dataset.m; window.scrollTo({ top: 0, behavior: 'smooth' }); return true; },
  newVisit() { const t = todayYmd(); openVisitSheet(null, { date: t.slice(0, 7) === st.month ? t : `${st.month}-01` }); },
  openVisit(el) { openVisitSheet(el.dataset.id); },
  quickTrip(el) {
    const v = store.get(el.dataset.id);
    if (!v) return;
    const t = todayYmd();
    openVisitSheet(null, { date: t.slice(0, 7) === st.month ? t : `${st.month}-01`, from: v.from, to: v.to, mode: v.mode, rt: v.rt, km: v.km, purpose: '' });
  },
  preview() { st.preview = true; window.scrollTo(0, 0); return true; },
  closePreview() { st.preview = false; return true; },
  print() { printSheet(); },
  excel() { downloadExcel(); },
  setStatus(el) {
    const s = el.dataset.v;
    if (s === 'submitted') {
      const t = claimTodoFor(st.month);
      const ticks = t && !t.done;
      const undo = markSubmitted(st.month);
      toast(ticks ? 'Claim marked submitted · to-do ticked' : 'Claim marked submitted', { actionLabel: 'Undo', action: undo });
      return;
    }
    const c = claimRec(st.month);
    const snap = store.snapshot(c.id);
    store.update(c.id, { status: s, submitted_on: s === 'draft' ? null : (s === 'submitted' ? todayYmd() : c.submitted_on || todayYmd()), paid_on: s === 'paid' ? todayYmd() : null });
    toast(s === 'draft' ? 'Claim marked as not submitted' : `Claim marked ${STATUS[s][0].toLowerCase()}`, { actionLabel: 'Undo', action: () => store.restore(snap) });
  }
};
export function onChange(e, ctx) {
  if (e.target.id === 'cl-date' && e.target.value) {
    const c = claimRec(st.month);
    store.update(c.id, { claim_date: e.target.value });
  }
}

// ---------- add / edit a visit ----------
export function openVisitSheet(id, defaults = {}) {
  const v0 = id ? store.get(id) : null;
  if (id && !v0) return;
  const cfg = getCfg();
  const codes = Object.keys(cfg.fixed);
  const v = v0 ? { ...v0 } : { date: todayYmd(), from: HO, to: '', mode: 'Car', rt: false, km: '', rate: '', actual: '', purpose: '', ...defaults };
  const placeOpts = [{ value: HO, label: HO }, ...codes.map(c => ({ value: c, label: cfg.names[c] || c, t: c }))];
  const plain = (isHO(v.from) && (!v.to || codes.includes(String(v.to).toUpperCase()))) || (isHO(v.to) && codes.includes(String(v.from).toUpperCase()));
  const html = `
  <form class="tf" novalidate>
    <div class="sh-top" style="margin-bottom:0"><h2>${v0 ? 'Visit' : 'Add a visit'}</h2><button type="button" class="ibtn" data-s="close" aria-label="Close">${icon('x')}</button></div>
    <label class="fl"><span>Date</span><input class="inp" type="date" name="date" value="${v.date || ''}"></label>
    <div class="fl"><span id="vf-tl">Going to</span><div class="chips-row" role="group" aria-labelledby="vf-tl">${codes.map(c => `<button type="button" class="chip" data-s="to" data-v="${esc(c)}" aria-pressed="${v.to === c}">${esc(cfg.names[c] || c)}</button>`).join('')}<button type="button" class="chip dashed" data-s="other" aria-expanded="${!plain}">${icon('plus')}Other place</button></div></div>
    <div class="ft-row" data-s="ftrow" ${plain ? 'hidden' : ''}>
      <div class="fl"><span>From</span>${pickerHTML({ name: 'from', value: v.from || '', options: placeOpts, placeholder: HO, label: 'From', allowNew: true })}</div>
      <button type="button" class="ibtn swap" data-s="swap" aria-label="Swap from and to" title="Swap">${icon('repeat')}</button>
      <div class="fl"><span>To</span>${pickerHTML({ name: 'to', value: v.to || '', options: placeOpts, placeholder: 'Choose or type', label: 'To', allowNew: true })}</div>
    </div>
    <div class="fl"><span id="vf-ml">By</span><div class="chips-row" role="radiogroup" aria-labelledby="vf-ml">${MODES.map(k => `<label class="rchip"><input type="radio" name="mode" value="${k}" ${v.mode === k ? 'checked' : ''}><span>${k}</span></label>`).join('')}</div></div>
    <label class="chk-line" data-s="rtwrap"><input type="checkbox" name="rt" ${v.rt ? 'checked' : ''}><span>Round trip to head office (R/T): use the fixed branch charge</span></label>
    <div class="grid2" data-s="kmwrap">
      <label class="fl"><span>Km</span><input class="inp" name="km" inputmode="decimal" value="${esc(v.km ?? '')}" placeholder="e.g. 42" autocomplete="off"></label>
      <label class="fl"><span>Rate (₹/km)</span><input class="inp" name="rate" inputmode="decimal" value="${esc(v.rate ?? '')}" placeholder="" autocomplete="off"></label>
    </div>
    <label class="fl" data-s="actwrap"><span>Actual cost (₹)</span><input class="inp" name="actual" inputmode="decimal" value="${esc(v.actual ?? '')}" placeholder="Ticket or fare paid" autocomplete="off"></label>
    <label class="fl"><span>Purpose of journey</span><input class="inp" name="purpose" value="${esc(v.purpose || '')}" placeholder="e.g. Stock audit, bank work" autocomplete="off"></label>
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
      const err = el.querySelector('[data-s="err"]');
      let rtTouched = !!v0 || defaults.rt !== undefined;
      const read = () => ({
        date: f.date.value || null, from: f.from.value.trim(), to: f.to.value.trim(),
        mode: (form.querySelector('[name="mode"]:checked') || {}).value || '',
        rt: f.rt.checked, km: f.km.value.trim(), rate: f.rate.value.trim(), actual: f.actual.value.trim(), purpose: f.purpose.value.trim()
      });
      const update = () => {
        const d = read();
        const perKm = !!cfg.perkm[d.mode];
        // a head office <-> branch trip by car or two wheeler is usually the fixed round trip
        const c0 = calc({ ...d, rt: true, rate: '' }, cfg);
        if (!rtTouched && perKm && c0.isFixed && !f.rt.checked) { f.rt.checked = true; d.rt = true; }
        const c = calc(d, cfg);
        el.querySelector('[data-s="rtwrap"]').hidden = !perKm || !c0.isFixed;
        el.querySelector('[data-s="kmwrap"]').hidden = !perKm || c.isFixed;
        el.querySelector('[data-s="actwrap"]').hidden = perKm;
        f.rate.placeholder = perKm ? String(cfg.perkm[d.mode]) : '';
        el.querySelectorAll('[data-s="to"]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.v.toUpperCase() === d.to.toUpperCase() || b.dataset.v.toUpperCase() === d.from.toUpperCase())));
        let txt;
        if (c.isActual) txt = c.amount ? `<b>₹${rupees(c.amount)}</b><span>actual cost by ${esc(d.mode.toLowerCase())}</span>` : `<span>Enter the actual cost of the ${esc(d.mode.toLowerCase() || 'trip')}</span>`;
        else if (c.isFixed) txt = `<b>₹${rupees(c.amount)}</b><span>fixed charge, ${esc(placeName(c.code, cfg))} round trip by ${esc(d.mode.toLowerCase())}</span>`;
        else txt = c.amount ? `<b>₹${rupees(c.amount)}</b><span>${d.km ? `${esc(d.km)} km × ₹${esc(String(c.rate))}` : `rate ₹${esc(String(c.rate))}`}</span>` : `<span>Enter the kilometres${d.mode ? ` (₹${cfg.perkm[d.mode] || 0}/km)` : ''}</span>`;
        el.querySelector('[data-s="amt"]').innerHTML = txt;
      };
      update();
      form.addEventListener('input', e => { if (e.target.name === 'rt') rtTouched = true; update(); });
      form.addEventListener('change', e => { if (e.target.name === 'rt') rtTouched = true; update(); });
      const pkFrom = f.from.closest('.pk'), pkTo = f.to.closest('.pk');
      el.querySelectorAll('[data-s="to"]').forEach(b => b.addEventListener('click', () => {
        if (!f.from.value.trim()) setPickerValue(pkFrom, HO);
        if (isHO(f.to.value.trim()) && !isHO(f.from.value.trim())) setPickerValue(pkFrom, b.dataset.v);
        else { setPickerValue(pkTo, b.dataset.v); if (!isHO(f.from.value.trim())) setPickerValue(pkFrom, HO); }
        update();
      }));
      const other = el.querySelector('[data-s="other"]');
      other.addEventListener('click', () => {
        const row = el.querySelector('[data-s="ftrow"]');
        row.hidden = !row.hidden;
        other.setAttribute('aria-expanded', String(!row.hidden));
        if (!row.hidden) pkTo.querySelector('.pk-btn').focus();
      });
      el.querySelector('[data-s="swap"]').addEventListener('click', () => { const a = f.from.value; setPickerValue(pkFrom, f.to.value); setPickerValue(pkTo, a); update(); });
      const del = el.querySelector('[data-s="delete"]');
      if (del) del.addEventListener('click', () => {
        const snap = store.snapshot(v0.id);
        store.remove(v0.id);
        closeSheet();
        toast('Visit deleted', { actionLabel: 'Undo', action: () => store.restore(snap) });
      });
      form.addEventListener('submit', e => {
        e.preventDefault();
        const d = read();
        const showErr = (msg, field) => { err.textContent = msg; err.hidden = false; field && field.focus(); };
        if (!d.date) return showErr('Pick the date of the visit.', f.date);
        const openRow = () => { el.querySelector('[data-s="ftrow"]').hidden = false; other.setAttribute('aria-expanded', 'true'); };
        if (!d.from) { openRow(); return showErr('Where did the journey start?', pkFrom.querySelector('.pk-btn')); }
        if (!d.to) return showErr('Where did you go? Tap a place above, or Other place.');
        if (!d.mode) return showErr('Pick the mode of travel.');
        const c = calc(d, cfg);
        if (c.isActual && !(+d.actual > 0)) return showErr('Enter the actual cost.', f.actual);
        if (!c.isActual && !c.isFixed && !(parseFloat(d.km) > 0) && !d.rate) return showErr('Enter the kilometres travelled.', f.km);
        const fields = { ...d, km: d.km === '' ? '' : parseFloat(d.km) || '', actual: c.isActual ? +d.actual : '', amount: Math.round(c.amount * 100) / 100, calc_rate: c.rate, is_fixed: c.isFixed, is_actual: c.isActual };
        if (v0) { store.update(v0.id, fields); toast(`Saved · ₹${rupees(fields.amount)}`); }
        else {
          const r = store.create('visit', fields);
          toast(`Visit added · ₹${rupees(r.amount)}`, { actionLabel: 'Undo', action: () => store.remove(r.id) });
        }
        if (d.date.slice(0, 7) !== st.month) st.month = d.date.slice(0, 7);
        closeSheet();
      });
    }
  });
}

// ---------- one place, from Settings > Claims ----------
export function openPlaceSheet(code0) {
  const cfg = getCfg();
  const has = code0 && cfg.fixed[code0];
  const v = has ? { code: code0, name: cfg.names[code0] || '', tw: cfg.fixed[code0].tw, car: cfg.fixed[code0].car } : { code: '', name: '', tw: '', car: '' };
  const html = `
  <form class="tf" novalidate>
    <div class="sh-top" style="margin-bottom:0"><div><h2>${has ? 'Edit place' : 'Add a place'}</h2><div class="sub">Fixed charge for a round trip from head office</div></div><button type="button" class="ibtn" data-s="close" aria-label="Close">${icon('x')}</button></div>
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
      <button type="submit" class="btn primary">${has ? 'Save' : 'Add place'}</button>
    </div>
  </form>`;
  openSheet(html, {
    label: has ? 'Edit place' : 'Add a place',
    focus: has ? null : '#pl-name',
    onMount(el) {
      const form = el.querySelector('form');
      const f = form.elements;
      const err = el.querySelector('[data-s="err"]');
      const showErr = (msg, field) => { err.textContent = msg; err.hidden = false; field && field.focus(); };
      const del = el.querySelector('[data-s="delete"]');
      if (del) del.addEventListener('click', () => {
        const cur = getCfg();
        if (Object.keys(cur.fixed).length <= 1) { showErr('Keep at least one place.'); return; }
        const before = { fixed: cur.fixed, names: cur.names };
        const fixed = { ...cur.fixed }; delete fixed[code0];
        const names = { ...cur.names }; delete names[code0];
        saveCfg({ fixed, names });
        closeSheet();
        toast(`${v.name || code0} removed`, { actionLabel: 'Undo', action: () => saveCfg(before) });
      });
      form.addEventListener('submit', e => {
        e.preventDefault();
        const num = x => { const n = parseFloat(String(x).replace(/[^\d.]/g, '')); return isNaN(n) ? null : n; };
        const name = f.name.value.trim();
        const code = f.code.value.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
        const car = num(f.car.value), tw = num(f.tw.value);
        if (!name) return showErr('Type the full name of the place.', f.name);
        if (code.length < 2) return showErr('Type a short code of 2 to 8 letters, as on the TE-01 form.', f.code);
        const cur = getCfg();
        if (code !== code0 && cur.fixed[code]) return showErr(`${code} is already used for ${cur.names[code] || code}.`, f.code);
        if (car === null || tw === null) return showErr('Enter both charges.', car === null ? f.car : f.tw);
        const fixed = {}, names = { ...cur.names };
        for (const k of Object.keys(cur.fixed)) fixed[k === code0 ? code : k] = k === code0 ? { tw, car } : cur.fixed[k];
        if (!has) fixed[code] = { tw, car };
        if (has && code !== code0) {
          delete names[code0];
          // saved visits keep pointing at the place
          for (const x of store.list('visit')) {
            const p = {};
            if (String(x.from || '').toUpperCase() === code0) p.from = code;
            if (String(x.to || '').toUpperCase() === code0) p.to = code;
            if (Object.keys(p).length) store.update(x.id, p);
          }
        }
        names[code] = name;
        saveCfg({ fixed, names });
        toast(has ? 'Place saved' : `${name} added`);
        closeSheet();
      });
    }
  });
}
