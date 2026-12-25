// Visits & claims: log visits as they happen; each month becomes a TE-01 travel expense
// claim, printed on A4 landscape (PDF) or saved to Excel. Outstation trips are in trips.js.
import * as store from '../store.js';
import { esc, icon, toast } from '../ui.js';
import { todayYmd, addDays, addMonths, parseYmd, dm, dmyNum, fmtDate, fmtTime, plural, combine, DOW_S, MON_S, MON_L } from '../dates.js';
import { pageHead, empty, setClaimInfo } from '../components.js';
import { setDone } from '../tasks.js';
import { loadXLSX } from '../xlsx.js';
import { workingDayFrom } from '../leaves.js';
import { modeLabel, getCfg, figures, legsOf, kmOf, routeOf, routeTitle, visitTitle, placeName, formName } from '../places.js';
import { showForm, printForm } from '../forms.js';
import { openVisitSheet as openSheetFor, repeatRoute } from './visit.js';
import * as Trips from './trips.js';

export { visitTitle };
const rupees = n => (+n || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const money0 = n => '₹' + (+n || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 });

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

// The local place names as printed, kept with a claim once it is handed in.
function namesFor(m) {
  const out = {};
  for (const v of visitsIn(m)) for (const l of legsOf(v)) for (const s of [l.from, l.to]) { const p = store.get(s); if (p && p.kind === 'place') out[s] = formName(s); }
  return out;
}

// Mark a month's claim submitted, and tick its to-do. Returns an undo function.
export function markSubmitted(m) {
  const c = claimRec(m);
  const snap = store.snapshot(c.id);
  const t = claimTodoFor(m);
  const tsnap = t ? store.snapshot(t.id) : null;
  store.update(c.id, { status: 'submitted', submitted_on: todayYmd(), paid_on: null, names: namesFor(m) });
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
    const r = routeOf(v);
    const k = JSON.stringify([r.start, r.stops, r.back, legsOf(v).map(l => l.mode)]);
    const e = seen.get(k) || { n: 0, v, last: '' };
    e.n++; if ((v.date || '') > e.last) { e.last = v.date; e.v = v; }
    seen.set(k, e);
  }
  return [...seen.values()].sort((a, b) => b.n - a.n || b.last.localeCompare(a.last)).slice(0, 5).map(e => e.v);
}

// "Car · 34 km × ₹15", "Car and auto · 14 km × ₹15, fare ₹240"
function visitSmall(v) {
  const L = legsOf(v);
  const modes = [...new Set(L.map(l => modeLabel(l.mode)).filter(Boolean))].map((m, i) => (i ? m.toLowerCase() : m));
  const by = modes.length > 1 ? `${modes.slice(0, -1).join(', ')} and ${modes[modes.length - 1]}` : modes[0] || '';
  if (L[0].fixed) return [by, 'fixed charge', v.purpose];
  const road = L.filter(l => !l.actual), fares = L.filter(l => l.actual).reduce((s, l) => s + (+l.amount || 0), 0);
  const rates = [...new Set(road.map(l => l.rate).filter(Boolean))];
  const km = kmOf(v);
  const sum = [km ? `${km} km${rates.length === 1 ? ` × ₹${rates[0]}` : ''}` : '', fares ? (road.length ? `fare ${money0(fares)}` : 'actual fare') : ''].filter(Boolean).join(', ');
  return [by, sum, v.purpose];
}
function miniRoute(v, cfg) {
  const L = legsOf(v);
  if (L.length < 2) return '';
  return `<span class="mini"><span>${esc(placeName(L[0].from, cfg))}</span>${L.map(l => `<i><em>${l.actual ? esc(money0(l.amount)) : `${esc(String(l.km))} km`}</em><span>${esc(placeName(l.to, cfg))}</span></i>`).join('')}</span>`;
}
function visitRow(v, cfg) {
  const d = parseYmd(v.date);
  return `<button type="button" class="vrow" data-act="openVisit" data-id="${v.id}">
    <span class="hl-d"><b>${d.getDate()}</b><small>${DOW_S[d.getDay()]}</small></span>
    <span class="v-tx"><b>${esc(routeTitle(v, cfg))}</b><small>${esc(visitSmall(v).filter(Boolean).join(' · '))}</small>${miniRoute(v, cfg)}</span>
    <span class="v-amt">${esc(money0(figures(v).amount))}</span>
  </button>`;
}

export const claimTabs = on => `<nav class="segs vtabs" aria-label="Visits and claims"><a href="#/claims" ${on === 0 ? 'aria-current="page"' : ''}>${icon('pin')}Local visits</a><a href="#/claims/trips" ${on === 1 ? 'aria-current="page"' : ''}>${icon('plane')}Outstation trips</a></nav>`;

export function render(ctx) {
  const today = ctx.today;
  if (ctx.params[0]) return Trips.render(ctx, claimTabs);
  const cfg = getCfg();
  if (!st.month) st.month = today.slice(0, 7);
  const m = st.month;
  if (st.preview) return previewPage(ctx);
  const visits = visitsIn(m);
  const total = visits.reduce((s, v) => s + figures(v).amount, 0);
  const km = Math.round(visits.reduce((s, v) => s + kmOf(v), 0) * 100) / 100;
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

  const quick = trips.length ? `<div class="row-scroll" role="group" aria-label="Add a usual trip" style="margin-top:12px">${trips.map(v => `<button type="button" class="chip dashed" data-act="quickTrip" data-id="${v.id}">${icon('plus')}${esc(routeTitle(v, cfg))}${v.mode && v.mode !== 'Car' ? ` · ${esc(v.mode === 'Two Wheeler' ? '2W' : v.mode)}` : ''}</button>`).join('')}</div>` : '';

  const body = visits.length
    ? `<div class="list" style="margin-top:14px">${visits.map(v => visitRow(v, cfg)).join('')}</div>`
    : `<div style="margin-top:14px">${empty(`No visits in ${monthLabel(m)}`, 'Add each visit on the day. At month end the TE-01 claim is ready to print.', `<button type="button" class="btn sm primary" data-act="newVisit">${icon('plus')}Add a visit</button>`)}</div>`;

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
    ${claimTabs(0)}
    <div class="cols" style="margin-top:20px">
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
  // a claim already handed in keeps the names it was printed with
  const names = claim && claim.status !== 'draft' ? claim.names : null;
  const at = s => esc(formName(s, names, cfg));
  const rows = visits.flatMap(v => legsOf(v).map(l => ({ v, l }))).map(({ v, l }, i) => {
    const kmTxt = l.fixed || l.actual ? 'NA' : (l.km || '');
    return `<div class="te-cols te-row"><div class="te-sl">${String(i + 1).padStart(2, '0')}</div><div class="te-c te-mono te-sm">${esc(dmyNum(v.date))}</div><div class="te-c">${at(l.from)}</div><div class="te-c">${at(l.to)}</div><div class="te-c">${esc(l.mode || '')}</div><div class="te-c">${esc(v.purpose || '')}</div><div class="te-rt">${l.rt ? '✓' : ''}</div><div class="te-c te-num${kmTxt === 'NA' ? ' te-na' : ''}">${esc(String(kmTxt))}</div><div class="te-c te-num${l.fixed ? ' te-fx' : ''}">${l.actual ? '' : esc(l.rate ? String(l.rate) : '')}</div><div class="te-amt">${l.amount ? rupees(l.amount) : ''}</div></div>`;
  });
  for (let i = rows.length; i < 5; i++) rows.push(`<div class="te-cols te-row"><div class="te-sl">${String(i + 1).padStart(2, '0')}</div><div class="te-c"></div><div class="te-c"></div><div class="te-c"></div><div class="te-c"></div><div class="te-c"></div><div class="te-rt"></div><div class="te-c"></div><div class="te-c"></div><div class="te-amt"></div></div>`);
  const total = visits.reduce((s, v) => s + figures(v).amount, 0);
  const codes = Object.keys(cfg.fixed);
  const grid = `<div class="te-fixed" style="grid-template-columns:repeat(${codes.length + 1},1fr)"><div class="k h">BRANCH</div>${codes.map(c => `<div class="h">${esc(c)}</div>`).join('')}<div class="k t">2-WHEELER</div>${codes.map(c => `<div class="t">${esc(cfg.fixed[c].tw)}</div>`).join('')}<div class="k t">CAR</div>${codes.map(c => `<div class="t">${esc(cfg.fixed[c].car)}</div>`).join('')}</div>`;
  return `<div class="te01" data-w="1030">
    <div class="te-head"><div class="te-logo"><img src="icons/logo.png" alt="Star"></div><div class="te-title"><b>Travel Expense Claim</b><span>Reimbursement of official travel</span></div><div class="te-form"><small>Form</small><strong>TE-01</strong></div></div>
    <div class="te-meta"><div><label>Date</label><span class="te-mono">${esc(dmyNum(claimDate))}</span></div><div><label>Name</label><span>${esc(cfg.name)}</span></div><div><label>Dept</label><span>${esc(cfg.dept)}</span></div></div>
    <div class="te-cols te-hd"><div class="c">Sl</div><div>Date</div><div>From</div><div>To</div><div>Mode</div><div>Purpose of journey</div><div class="c">R/T</div><div class="r">Km</div><div class="r">Rate</div><div class="r">Sub total</div></div>
    ${rows.join('')}
    <div class="te-total"><div>Total claimed (₹)</div><div>${rupees(total)}</div></div>
    <div class="te-sign"><div><div class="te-rule">Authorised signature</div></div><div><div class="te-rule">Employee signature</div></div></div>
    <div class="te-ref"><h4>Rate reference</h4><div class="te-rates"><div><span>Car</span><span>₹${rupees(cfg.perkm['Car'])} / km</span></div><div><span>Two wheeler</span><span>₹${rupees(cfg.perkm['Two Wheeler'])} / km</span></div></div><div class="te-subh">Fixed charges — branch ⇄ head office visit</div>${grid}</div>
  </div>`;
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

// leaving Visits & claims closes the claim form, so coming back shows the month again
export function leave() { st.preview = false; }

export function mount(el, ctx) {
  if (ctx.params[0]) return Trips.mount(el, ctx);
  if (st.preview) showForm();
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
  const names = claim && claim.status !== 'draft' ? claim.names : null;
  const rows = visits.flatMap(v => legsOf(v).map(l => ({ v, l })));
  const n = rows.length;
  const aoa = [
    [cfg.company], [cfg.address || ''], ['TRAVEL EXPENSE CLAIM FORM'], [],
    ['DATE', dmyNum(cd), '', 'NAME', cfg.name, '', 'DEPARTMENT', cfg.dept], [],
    ['Sl No.', 'Date', 'Journey From', 'Journey To', 'Mode of Journey', 'Purpose of Journey', 'Km', 'Rate', 'Sub Total']
  ];
  const top = aoa.length;
  rows.forEach(({ v, l }, i) => {
    const km = l.actual || l.fixed || !+l.km ? '' : Number(l.km);
    aoa.push([i + 1, dmyNum(v.date), formName(l.from, names, cfg), formName(l.to, names, cfg), l.mode || '', v.purpose || '', km, l.actual || !l.rate ? '' : Number(l.rate), null]);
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
    const row = top + i + 1, f = rows[i].l;
    ws['I' + row] = f.actual ? { t: 'n', v: +f.amount || 0 }
      : { t: 'n', f: 'IF(AND(G' + row + '<>"",H' + row + '<>""),G' + row + '*H' + row + ',IF(H' + row + '<>"",H' + row + ',0))', v: +f.amount || 0 };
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
  ...Trips.actions,
  month(el) { st.month = addMonths(`${st.month}-01`, +el.dataset.n, 1).slice(0, 7); return true; },
  thisMonth() { st.month = todayYmd().slice(0, 7); return true; },
  goMonth(el) { st.month = el.dataset.m; window.scrollTo({ top: 0, behavior: 'smooth' }); return true; },
  newVisit() { const t = todayYmd(); openVisitSheet(null, { date: t.slice(0, 7) === st.month ? t : `${st.month}-01` }); },
  openVisit(el) { openVisitSheet(el.dataset.id); },
  quickTrip(el) {
    const v = store.get(el.dataset.id);
    if (!v) return;
    const t = todayYmd();
    openVisitSheet(null, { date: t.slice(0, 7) === st.month ? t : `${st.month}-01`, route: repeatRoute(v) });
  },
  preview() { st.preview = true; window.scrollTo(0, 0); return true; },
  closePreview() { st.preview = false; return true; },
  print() { printForm(sheetHTML(st.month)); },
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
    const t = s === 'draft' ? claimTodoFor(st.month) : null; // not submitted after all: its to-do opens again
    const tsnap = t && t.done ? store.snapshot(t.id) : null;
    if (tsnap) setDone(t.id, false);
    store.update(c.id, { status: s, submitted_on: s === 'draft' ? null : (s === 'submitted' ? todayYmd() : c.submitted_on || todayYmd()), paid_on: s === 'paid' ? todayYmd() : null, names: s === 'draft' ? null : c.names || namesFor(st.month) });
    toast(s === 'draft' ? 'Claim marked as not submitted' : `Claim marked ${STATUS[s][0].toLowerCase()}`, { actionLabel: 'Undo', action: () => { if (tsnap) store.restore(tsnap); store.restore(snap); } });
  }
};
export function onChange(e, ctx) {
  if (ctx.params[0]) return Trips.onChange(e, ctx);
  if (e.target.id === 'cl-date' && e.target.value) {
    const c = claimRec(st.month);
    store.update(c.id, { claim_date: e.target.value });
  }
}

// ---------- add / edit a visit ----------
export function openVisitSheet(id, defaults = {}) {
  openSheetFor(id, defaults, { onSaved: d => { if (d.slice(0, 7) !== st.month) st.month = d.slice(0, 7); } });
}
