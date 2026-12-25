// Outstation trips: the list of trips, one trip with its expenses, and its claim on form TE-02.
// Shown inside Visits & claims: #/claims/trips, #/claims/trip/<id>, #/claims/te02/<id>.
import * as store from '../store.js';
import { esc, icon, toast, openSheet, closeSheet } from '../ui.js';
import { todayYmd, dm, dmyNum, fmtDate, fmtTime, plural } from '../dates.js';
import { pageHead, empty, setTripInfo } from '../components.js';
import { getCfg } from '../places.js';
import { showForm, printForm } from '../forms.js';
import { tripExcel } from '../excel.js';
import {
  TYPES, CURRENCIES, TRIP_STATUS, typeIcon, ownTypes, statusOf, sumOf, isSum, amountOf, needsRate, listTrips, expensesOf, tripSum,
  tripName, tripDates, formDates, isOn, dayOf, likelyTrip, claimRows, inWords, tripTodoId, syncTripTodo, setTripStatus, claimLoose, removeTrip
} from '../trips.js';

const rupees = n => (+n || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const money = n => '₹' + (+n || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 });
const go = h => { location.hash = h; };
const statusTag = t => { const [l, c] = TRIP_STATUS[statusOf(t)]; return `<span class="dtag" style="background:var(--${c}-s);color:var(--${c})">${l}</span>`; };
const andList = a => (a.length < 2 ? a.join('') : `${a.slice(0, -1).join(', ')} and ${a[a.length - 1]}`);

// The line under the to-do: "Claims · ₹2,980 · 5 expenses"
setTripInfo(id => {
  const t = store.get(id);
  if (!t) return 'Claims';
  const s = tripSum(t);
  return s.n ? `Claims · ${money(s.total)} · ${plural(s.n, 'expense')}` : 'Claims · no expenses yet';
});

const openTodo = t => { const x = store.get(tripTodoId(t.id)); return x && !x.done && statusOf(t) === 'draft' ? x : null; };

// ---------- the ticket: place on the left, money on the torn-off stub ----------
function ticketInner(t, s, { today, big = false } = {}) {
  const st = statusOf(t);
  const day = dayOf(t, today);
  const note = big || st === 'draft'
    ? [s.n ? plural(s.n, 'expense') : 'No expenses yet', day].filter(Boolean).join(', ')
    : `${plural(s.n, 'expense')}, ${plural(s.bills, 'bill')}`;
  const tag = st !== 'draft' ? statusTag(t) : s.missing ? `<span class="tk-tag">${s.missing === 1 ? '1 bill missing' : `${s.missing} bills missing`}</span>` : '';
  return `<span class="tk-m"><span class="tk-c">${esc(tripName(t))}</span><span class="tk-w">${esc(tripDates(t))}</span>${t.purpose ? `<span class="tk-y">${esc(t.purpose)}</span>` : ''}</span>
    <span class="tk-s"><b>${esc(money(s.total))}</b><small>${esc(note)}</small>${tag}</span>`;
}
const ticket = (t, on, today) => `<button type="button" class="tkt${on ? ' on' : ''}" data-act="goto" data-href="#/claims/trip/${t.id}">${ticketInner(t, tripSum(t), { today })}</button>`;

function expenseRow(e, trip) {
  const locked = trip && statusOf(trip) !== 'draft';
  const foreign = e.cur && e.cur !== 'INR';
  const sub = [e.type && e.type !== e.what ? e.type : '', !trip ? fmtDate(e.date) : '', foreign ? `${(+e.base || 0).toLocaleString('en-IN')} ${e.cur}` : ''].filter(Boolean).join(' · ');
  const amt = needsRate(e, trip) ? `${(+e.base || 0).toLocaleString('en-IN')} ${e.cur}` : money(amountOf(e, trip));
  return `<button type="button" class="vrow ex${e.bill ? '' : ' missing'}" data-act="openExpense" data-id="${e.id}"${locked ? ' data-locked="1"' : ''}><span class="ex-ic">${icon(typeIcon(e.type))}</span><span class="v-tx"><b>${esc(e.what || e.type || 'Expense')}</b><small>${esc(sub)}</small></span><span class="ex-r"><span class="v-amt">${esc(amt)}</span>${e.bill ? '<span class="bno">Bill kept</span>' : '<span class="bno miss">No bill yet</span>'}</span></button>`;
}

// ---------- screens ----------
export function render(ctx, claimTabs) {
  const [what, id] = ctx.params;
  if (what === 'trip' || what === 'te02') {
    const t = store.get(id);
    if (t && t.kind === 'trip') return what === 'trip' ? tripPage(t, ctx) : claimPage(t);
  }
  return listPage(ctx, claimTabs);
}

function listPage(ctx, claimTabs) {
  const today = ctx.today;
  const trips = listTrips();
  const loose = expensesOf(null);
  const near = likelyTrip(today);
  const byYear = new Map();
  for (const t of trips) { const y = (t.from || '').slice(0, 4); if (!byYear.has(y)) byYear.set(y, []); byYear.get(y).push(t); }
  const newBtn = `<span class="wk-nav"><button type="button" class="btn sm" data-act="newTrip">${icon('plus')}New trip</button></span>`;

  const lists = trips.length
    ? [...byYear.entries()].map(([y, ts], i) => `<div class="wk-head"${i ? ' style="margin-top:28px"' : ''}><span class="wk-title cal-title">${y}</span>${i ? '' : newBtn}</div><div class="tk-list">${ts.map(t => ticket(t, !!near && near.id === t.id, today)).join('')}</div>`).join('')
    : `${empty('No trips yet', 'Make a trip when you travel out of town. Add each flight, cab, hotel or meal you pay for, and the TE-02 claim is ready when you return.', `<button type="button" class="btn sm primary" data-act="newTrip">${icon('plus')}New trip</button>`)}`;
  const looseList = loose.length ? `<div class="sh" style="margin-top:28px"><h2>Without a trip</h2><button type="button" class="btn sm" data-act="claimLoose">${icon('receipt')}Make a claim</button></div><div class="list">${loose.map(e => expenseRow(e, null)).join('')}</div>` : '';

  const due = trips.filter(t => statusOf(t) === 'submitted').map(t => ({ t, total: tripSum(t).total }));
  const dueTotal = due.reduce((s, x) => s + x.total, 0);
  const receive = due.length ? `<section class="side-card claim-card" aria-labelledby="tr-h"><div class="sh"><h2 id="tr-h">To receive</h2></div>
      <div class="big-n">${esc(money(dueTotal))}${due.length === 1 ? `<small>${esc(tripName(due[0].t))}${due[0].t.submitted_on ? `, submitted ${esc(fmtDate(due[0].t.submitted_on))}` : ''}</small>` : `<small>${plural(due.length, 'claim')} submitted</small>`}</div>
      ${due.length === 1 ? `<div class="acts-l" style="margin-top:14px"><button type="button" class="btn primary" data-act="tripStatus" data-id="${due[0].t.id}" data-v="paid">${icon('check')}Mark paid</button></div>`
    : `<div class="rcv">${due.map(x => `<div><span><b>${esc(tripName(x.t))}</b><small>${esc(money(x.total))}</small></span><button type="button" class="btn sm" data-act="tripStatus" data-id="${x.t.id}" data-v="paid">${icon('check')}Mark paid</button></div>`).join('')}</div>`}
    </section>` : '';

  const open = trips.filter(t => statusOf(t) === 'draft').map(t => ({ t, total: tripSum(t).total }));
  const looseSum = tripSum(null).total;
  const parts = open.filter(x => x.total).map(x => `${tripName(x.t)} ${money(x.total)}`);
  if (looseSum) parts.push(`without a trip ${money(looseSum)}`);
  const next = open.map(x => openTodo(x.t)).filter(Boolean).sort((a, b) => a.due_date.localeCompare(b.due_date))[0];
  const openSum = open.reduce((s, x) => s + x.total, 0) + looseSum;
  const waiting = openSum || next ? `<section class="side-card claim-card" aria-labelledby="tn-h"><div class="sh"><h2 id="tn-h">Not submitted</h2></div>
      <div class="big-n">${esc(money(openSum))}${parts.length ? `<small>${esc(andList(parts))}</small>` : ''}</div>
      ${next ? todoButton(next) : ''}</section>` : '';

  const inYear = (byYear.get(today.slice(0, 4)) || []).filter(t => !t.loose).length;
  const sub = [`${plural(inYear, 'trip')} in ${today.slice(0, 4)}`, dueTotal ? `${money(dueTotal)} to receive` : ''].filter(Boolean).join(' · ');
  return `
  ${pageHead({ title: 'Visits & claims', sub, action: `<button type="button" class="hadd" data-act="newExpense" aria-label="Add expense">${icon('plus')}<span class="hide-phone">Add expense</span></button>` })}
  <div class="page">
    ${claimTabs(1)}
    <div class="cols" style="margin-top:20px">
      <div class="stack"><section aria-label="Outstation trips">${lists}${looseList}</section></div>
      <div class="stack">${receive}${waiting}${!receive && !waiting ? `<section class="side-card claim-card"><div class="sh"><h2>Paper bills</h2></div><p class="hint">Keep the bills in an envelope. The claim tells you which number to write on each one.</p></section>` : ''}</div>
    </div>
  </div>`;
}

const todoButton = x => `<button type="button" class="claim-todo" data-act="edit" data-id="${x.id}">${icon('bell')}<span><b>To-do on ${esc(fmtDate(x.due_date))}${x.due_time ? `, ${esc(fmtTime(x.due_time))}` : ''}</b><small>${esc(x.title)}</small></span></button>`;

function tripPage(t, ctx) {
  const s = tripSum(t), st = statusOf(t);
  const days = [...new Set(s.list.map(e => e.date))].sort().reverse();
  const todo = openTodo(t);
  const rows = days.map(d => `<div class="ex-day">${esc(fmtDate(d))}</div><div class="list">${s.list.filter(e => e.date === d).reverse().map(e => expenseRow(e, t)).join('')}</div>`).join('');
  const when = st === 'submitted' && t.submitted_on ? ` ${dm(t.submitted_on)}` : st === 'paid' && t.paid_on ? ` ${dm(t.paid_on)}` : '';
  const [sl, sc] = TRIP_STATUS[st];
  return `
  <div class="page" style="padding-top:14px">
    <a class="back-l" href="#/claims/trips">${icon('left')}Outstation trips</a>
    <h1 class="vh">${esc(tripName(t))}</h1>
    <div class="cols">
      <div class="stack"><section aria-label="Expenses">
        <div class="tkt big${isOn(t, ctx.today) || (likelyTrip(ctx.today) || {}).id === t.id ? ' on' : ''}">${ticketInner(t, s, { today: ctx.today, big: true })}</div>
        ${st === 'draft' ? `<button type="button" class="btn primary full ex-add" data-act="newExpense" data-trip="${t.id}">${icon('plus')}Add expense</button>` : `<div class="note" style="margin-top:12px">${icon('info')}<span>This claim is ${sl.toLowerCase()}, so it can't be changed. To correct it, press <b>Undo status</b> first.</span></div>`}
        ${s.noRate ? `<div class="note" style="margin-top:12px">${icon('info')}<span>Enter the ${esc(t.cur || 'currency')} rate to see these in rupees. <button type="button" class="lnk" data-act="editTrip" data-id="${t.id}">Enter the rate</button></span></div>` : ''}
        ${rows || `<p class="hint" style="margin-top:16px">Add what you pay for: cabs, food, a hotel, a flight. Leave out anything the company booked.</p>`}
      </section></div>
      <div class="stack"><section class="side-card claim-card" aria-labelledby="tc-h">
        <div class="sh"><h2 id="tc-h">Claim</h2><span class="dtag" style="background:var(--${sc}-s);color:var(--${sc})">${sl}${esc(when)}</span></div>
        <div class="big-n">${esc(money(s.total))}<small>${plural(s.n, 'expense')}, ${s.missing ? `${s.missing} without a bill` : plural(s.bills, 'bill')}${t.cur && t.rate ? `. 1 ${esc(t.cur)} = ₹${esc(String(t.rate))}` : ''}</small></div>
        ${todo ? todoButton(todo) : ''}
        <div class="acts-l" style="margin-top:14px">
          <button type="button" class="btn primary" data-act="goto" data-href="#/claims/te02/${t.id}" ${s.n ? '' : 'disabled'}>${icon('receipt')}TE-02 claim form</button>
          ${statusButtons(t, s)}
        </div>
        ${st === 'draft' ? `<div class="acts-l" style="margin-top:14px">${t.loose ? '' : `<button type="button" class="btn sm" data-act="editTrip" data-id="${t.id}">${icon('pencil')}Edit trip</button>`}<button type="button" class="btn sm danger" data-act="removeTrip" data-id="${t.id}">${icon('trash')}${t.loose ? 'Undo this claim' : 'Delete trip'}</button></div>` : ''}
      </section></div>
    </div>
  </div>`;
}

const statusButtons = (t, s) => {
  const st = statusOf(t);
  return `${s.n && st === 'draft' ? `<button type="button" class="btn" data-act="tripStatus" data-id="${t.id}" data-v="submitted">Mark submitted</button>` : ''}${st === 'submitted' ? `<button type="button" class="btn" data-act="tripStatus" data-id="${t.id}" data-v="paid">Mark paid</button>` : ''}${st !== 'draft' ? `<button type="button" class="btn ghost sm" data-act="tripStatus" data-id="${t.id}" data-v="draft">Undo status</button>` : ''}`;
};

// ---------- the claim, form TE-02 ----------
const claimDate = t => t.claim_date || todayYmd();
export function te02HTML(t, cfg = getCfg()) {
  const rows = claimRows(t), s = tripSum(t);
  const row = r => `<div class="te-c4 te-row"><div class="te-c te-mono te-sm">${esc(dmyNum(r.e.date))}</div><div class="te-c">${esc(r.text)}</div><div class="te-amt">${rupees(r.amount)}</div><div class="te-rt">${r.no || '<span class="te-nb">No bill</span>'}</div></div>`;
  const blank = '<div class="te-c4 te-row"><div class="te-c"></div><div class="te-c"></div><div class="te-amt"></div><div class="te-rt"></div></div>';
  const bills = s.bills ? `${s.bills} attached, numbered ${s.bills === 1 ? '1' : `1 to ${s.bills}`}${s.missing ? `. ${s.missing} without a bill` : ''}` : 'None attached';
  return `<div class="te01 te02" data-w="760">
    <div class="te-head"><div class="te-logo"><img src="icons/logo.png" alt="Star"></div><div class="te-title"><b>Outstation Expense Claim</b><span>Reimbursement of official travel</span></div><div class="te-form"><small>Form</small><strong>TE-02</strong></div></div>
    <div class="te-meta"><div><label>Date</label><span class="te-mono">${esc(dmyNum(claimDate(t)))}</span></div><div><label>Name</label><span>${esc(cfg.name)}</span></div><div><label>Dept</label><span>${esc(cfg.dept)}</span></div></div>
    <div class="te-meta"><div><label>Place</label><span>${esc(t.loose ? 'NA' : t.place)}</span></div><div><label>Dates</label><span class="te-mono">${esc(formDates(t))}</span></div><div><label>Purpose</label><span>${esc(t.loose ? 'Other expenses' : t.purpose || '')}</span></div></div>
    <div class="te-c4 te-hd"><div>Date</div><div>Particulars</div><div class="r">Amount (₹)</div><div class="c">Supporting reference</div></div>
    ${rows.map(row).join('')}${blank.repeat(Math.max(0, 5 - rows.length))}
    <div class="te-end"><div class="te-total te-t2"><div>Total claimed (₹)</div><div>${rupees(s.total)}</div><div></div></div>
    <div class="te-words"><label>In words</label><span>${esc(inWords(s.total))}</span></div>
    <div class="te-words"><label>Bills</label><span>${esc(bills)}</span></div>
    <div class="te-sign"><div><div class="te-rule">Authorised signature</div></div><div><div class="te-rule">Employee signature</div></div></div></div>
  </div>`;
}

function claimPage(t) {
  const s = tripSum(t), rows = claimRows(t);
  const missing = rows.filter(r => !r.no);
  const line = r => `<li><i>${r.no || '–'}</i><b>${esc(r.e.what || r.e.type)}</b><span>${esc(money(r.amount))}</span></li>`;
  return `
  ${pageHead({ title: t.loose ? 'Expense claim' : `${t.place} claim`, sub: `${plural(s.n, 'expense')} · ${plural(s.bills, 'bill')} · ${money(s.total)}` })}
  <div class="page">
    <div class="te-bar">
      <a class="btn" href="#/claims/trip/${t.id}">${icon('left')}Back</a>
      ${statusOf(t) === 'draft' ? `<label class="fl te-date"><span>Claim date</span><input class="inp" type="date" id="tr-date" value="${claimDate(t)}"></label>` : ''}
      <span class="sp"></span>
      <button type="button" class="btn" data-act="tripExcel" data-id="${t.id}">${icon('sheet')}Excel</button>
      <button type="button" class="btn primary" data-act="tripPrint" data-id="${t.id}">${icon('print')}Print / PDF</button>
      ${statusButtons(t, s)}
    </div>
    ${s.noRate ? `<div class="note" style="margin-top:14px">${icon('info')}<span>The ${esc(t.cur || '')} rate is missing, so ${plural(s.noRate, 'amount')} show as zero. <button type="button" class="lnk" data-act="editTrip" data-id="${t.id}">Enter the rate</button></span></div>` : ''}
    <div class="clm-g">
      <div class="te-wrap" id="te-wrap">${te02HTML(t)}</div>
      <section class="side-card bl-n" aria-labelledby="bl-h"><h3 id="bl-h">Number your bills</h3>
        ${s.bills ? `<p>Write these numbers on the paper bills and pin them behind the form in this order.</p><ol>${rows.filter(r => r.no).map(line).join('')}</ol>` : '<p>No bills are marked as kept yet.</p>'}
        ${missing.length ? `<div class="bl-m"><b>No bill yet</b><ol>${missing.map(line).join('')}</ol></div>` : ''}
      </section>
    </div>
  </div>`;
}

export function mount(el, ctx) {
  if (ctx.params[0] === 'te02') showForm();
}

const locked = t => { if (!t || statusOf(t) === 'draft') return false; toast(`This claim is ${TRIP_STATUS[statusOf(t)][0].toLowerCase()}. Press Undo status to change it.`, { duration: 6000 }); return true; };

export const actions = {
  newTrip() { openTripSheet(null); },
  editTrip(el) { if (!locked(store.get(el.dataset.id))) openTripSheet(el.dataset.id); },
  newExpense(el) { openExpenseSheet(null, { trip: el && el.dataset ? el.dataset.trip : '' }); },
  openExpense(el) { const e = store.get(el.dataset.id); if (e && !locked(e.trip_id && store.get(e.trip_id))) openExpenseSheet(e.id); },
  claimLoose() { const t = claimLoose(); if (t) { go(`#/claims/trip/${t.id}`); toast('Claim made from the expenses without a trip', { actionLabel: 'Undo', action: () => { removeTrip(t.id); go('#/claims/trips'); } }); } },
  removeTrip(el) {
    const t = store.get(el.dataset.id);
    if (!t) return;
    const undo = removeTrip(t.id);
    go('#/claims/trips');
    toast(t.loose ? 'Claim undone. The expenses are kept.' : `${t.place} trip and its expenses deleted`, { actionLabel: 'Undo', action: undo, duration: 8000 });
  },
  tripStatus(el) {
    const s = el.dataset.v, t = store.get(el.dataset.id);
    if (!t) return;
    const ticks = !!openTodo(t) && s !== 'draft';
    const undo = setTripStatus(t.id, s);
    toast(s === 'draft' ? 'Claim marked as not submitted' : `${tripName(t)} claim marked ${TRIP_STATUS[s][0].toLowerCase()}${ticks ? ' · to-do ticked' : ''}`, { actionLabel: 'Undo', action: undo });
  },
  tripPrint(el) { const t = store.get(el.dataset.id); if (t) printForm(te02HTML(t), { portrait: true }); },
  tripExcel(el) { const t = store.get(el.dataset.id); if (t) tripExcel(t); }
};
export function onChange(e, ctx) {
  if (e.target.id === 'tr-date' && e.target.value) store.update(ctx.params[1], { claim_date: e.target.value });
}

// ---------- new or edited trip ----------
export function openTripSheet(id, defaults = {}) {
  const t = id ? store.get(id) : null;
  if (id && !t) return;
  const v = t || { place: '', from: defaults.date || todayYmd(), to: '', purpose: '', cur: null, rate: null };
  const known = !v.cur || CURRENCIES.includes(v.cur);
  const html = `
  <form class="tf" novalidate>
    <div class="sh-top" style="margin-bottom:0"><h2>${t ? 'Edit trip' : 'New trip'}</h2><button type="button" class="ibtn" data-s="close" aria-label="Close">${icon('x')}</button></div>
    <label class="fl"><span>Going to</span><input class="inp" name="place" id="tp-place" value="${esc(v.place)}" placeholder="e.g. Chennai" autocomplete="off"></label>
    <div class="grid2"><label class="fl"><span>From</span><input class="inp" type="date" name="from" value="${v.from || ''}"></label><label class="fl"><span>To</span><input class="inp" type="date" name="to" value="${v.to || ''}"></label></div>
    <label class="fl"><span>Purpose</span><input class="inp" name="purpose" value="${esc(v.purpose || '')}" placeholder="e.g. Supplier meeting" autocomplete="off"></label>
    <div class="fl"><span id="tp-cl">Money spent in</span><div class="segc" role="radiogroup" aria-labelledby="tp-cl"><label><input type="radio" name="kind" value="inr" ${v.cur ? '' : 'checked'}><span>Rupees only</span></label><label><input type="radio" name="kind" value="cur" ${v.cur ? 'checked' : ''}><span>Another currency too</span></label></div></div>
    <div data-s="curs" ${v.cur ? '' : 'hidden'} class="stack-s">
      <div class="chips-row" role="group" aria-label="Currency">${[...CURRENCIES, 'Other'].map(c => `<button type="button" class="chip" data-cur="${c}" aria-pressed="${v.cur ? (known ? v.cur === c : c === 'Other') : c === CURRENCIES[0]}">${c}</button>`).join('')}</div>
      <div class="grid2"><label class="fl" data-s="code" ${known ? 'hidden' : ''}><span>Currency code</span><input class="inp" name="code" value="${known ? '' : esc(v.cur)}" maxlength="3" placeholder="e.g. QAR" autocomplete="off" autocapitalize="characters" style="text-transform:uppercase"></label>
      <label class="fl"><span data-s="rl"></span><input class="inp" name="rate" inputmode="decimal" value="${v.rate || ''}" placeholder="e.g. 26.23, or fill in later" autocomplete="off"></label></div>
    </div>
    <div class="note">${icon('info')}<span>If the company booked the flight or hotel, leave it out. Add it only when <b>you paid</b>.</span></div>
    <p class="ferr" data-s="err" role="alert" hidden></p>
    <div class="sh-acts"><span class="sp"></span><button type="button" class="btn" data-s="close">Cancel</button><button type="submit" class="btn primary">${t ? 'Save' : 'Create trip'}</button></div>
  </form>`;
  openSheet(html, {
    label: t ? 'Edit trip' : 'New trip',
    focus: t ? null : '#tp-place',
    onMount(el) {
      const form = el.querySelector('form'), f = form.elements;
      const err = el.querySelector('[data-s="err"]');
      const showErr = (msg, field) => { err.textContent = msg; err.hidden = false; field && field.focus(); };
      const curs = el.querySelector('[data-s="curs"]'), code = el.querySelector('[data-s="code"]');
      const pick = () => { const b = el.querySelector('[data-cur][aria-pressed="true"]'); return b ? b.dataset.cur : ''; };
      const cur = () => (pick() === 'Other' ? f.code.value.trim().toUpperCase() : pick());
      const label = () => { el.querySelector('[data-s="rl"]').textContent = `1 ${cur() || 'unit'} in rupees`; };
      label();
      form.addEventListener('change', e => { if (e.target.name === 'kind') curs.hidden = f.kind.value !== 'cur'; if (e.target.name === 'from' && f.from.value && (!f.to.value || f.to.value < f.from.value)) f.to.value = f.from.value; });
      form.addEventListener('input', label);
      el.querySelectorAll('[data-cur]').forEach(b => b.addEventListener('click', () => {
        el.querySelectorAll('[data-cur]').forEach(x => x.setAttribute('aria-pressed', String(x === b)));
        code.hidden = b.dataset.cur !== 'Other';
        if (!code.hidden) f.code.focus();
        label();
      }));
      form.addEventListener('submit', e => {
        e.preventDefault();
        const place = f.place.value.trim();
        if (!place) return showErr('Type where you are going.', f.place);
        if (!f.from.value) return showErr('Pick the first day.', f.from);
        const to = f.to.value || f.from.value;
        if (to < f.from.value) return showErr('The last day is before the first day.', f.to);
        const c = f.kind.value === 'cur' ? cur() : null;
        if (c !== null && !/^[A-Z]{3}$/.test(c)) return showErr('Type the three letters of the currency, like QAR.', f.code);
        const rate = c ? parseFloat(f.rate.value.replace(/[^\d.]/g, '')) || null : null;
        const foreign = t ? expensesOf(t.id).filter(x => x.cur && x.cur !== 'INR') : [];
        if (!c && foreign.length) return showErr(`${plural(foreign.length, 'expense')} on this trip ${foreign.length === 1 ? 'is' : 'are'} in ${t.cur}. Change ${foreign.length === 1 ? 'it' : 'them'} to rupees first.`);
        const fields = { place, from: f.from.value, to, purpose: f.purpose.value.trim(), cur: c, rate };
        if (t) {
          foreign.forEach(x => { if (x.cur !== c) store.update(x.id, { cur: c }); });
          store.update(t.id, fields);
          syncTripTodo(store.get(t.id));
          toast('Trip saved');
          closeSheet();
          return;
        }
        const r = store.create('trip', { ...fields, status: 'draft', claim_date: null, submitted_on: null, paid_on: null });
        syncTripTodo(r);
        const todo = store.get(tripTodoId(r.id));
        toast(`${place} trip created${todo ? ` · claim to-do on ${fmtDate(todo.due_date)}` : ''}`, { actionLabel: 'Undo', action: () => { removeTrip(r.id); if (location.hash.endsWith(r.id)) go('#/claims/trips'); } });
        window.addEventListener('popstate', () => go(`#/claims/trip/${r.id}`), { once: true });
        closeSheet();
      });
    }
  });
}

// ---------- add or edit an expense ----------
// trip: the trip it is added from. With none, you can choose; the nearest trip is offered first.
export function openExpenseSheet(id, { trip = '' } = {}) {
  const e0 = id ? store.get(id) : null;
  if (id && !e0) return;
  const today = todayYmd();
  const open = listTrips().filter(t => statusOf(t) === 'draft');
  const near = likelyTrip(today);
  let tid = e0 ? (e0.trip_id && store.get(e0.trip_id) ? e0.trip_id : '') : trip || (near ? near.id : '');
  const choose = !trip && open.length > 0;
  const T = () => (tid ? store.get(tid) : null);
  const own = ownTypes().slice(0, 4);
  const types = [...TYPES.map(t => t[0]), ...own, 'Other'];
  const dateFor = t => (!t || isOn(t, today) ? today : today > t.to ? t.to : t.from);
  const v = e0 || { type: 'Cab', what: '', raw: '', cur: 'INR', date: dateFor(T()), bill: true };
  const html = `
  <form class="tf xf" novalidate>
    <div class="sh-top" style="margin-bottom:0"><div><h2>${e0 ? 'Expense' : 'Add expense'}</h2><p class="sub" data-s="sub" style="margin-bottom:0"></p></div><button type="button" class="ibtn" data-s="close" aria-label="Close">${icon('x')}</button></div>
    ${choose ? `<div class="fl"><span id="xf-tl">For</span><div class="chips-row" role="group" aria-labelledby="xf-tl">${open.map(t => `<button type="button" class="chip" data-trip="${t.id}">${esc(tripName(t))}</button>`).join('')}<button type="button" class="chip" data-trip="">No trip</button></div></div>` : ''}
    <div class="amtbig"><div class="segc cur" data-s="cur"></div><input id="xf-amt" name="amt" inputmode="text" value="${esc(v.raw || '')}" placeholder="0" aria-label="Amount" autocomplete="off"><div class="conv" data-s="conv" aria-live="polite"></div></div>
    <label class="fl" data-s="rate" hidden><span data-s="rl"></span><input class="inp" name="rate" inputmode="decimal" placeholder="e.g. 26.23" autocomplete="off"></label>
    <div class="ty${types.length > 6 ? ' four' : ''}" role="radiogroup" aria-label="Type">${types.map(t => `<label><input type="radio" name="type" value="${esc(t)}"${(types.includes(v.type) ? v.type : 'Other') === t ? ' checked' : ''}><span>${icon(typeIcon(t))}${esc(t)}</span></label>`).join('')}</div>
    <label class="fl" data-s="own" hidden><span>What type is it?</span><input class="inp" name="own" value="${types.includes(v.type) ? '' : esc(v.type || '')}" placeholder="e.g. Courier" autocomplete="off"></label>
    <div class="grid2"><label class="fl"><span>What for</span><input class="inp" name="what" value="${esc(v.what || '')}" autocomplete="off"></label><label class="fl"><span>Date</span><input class="inp" type="date" name="date" value="${v.date || today}"></label></div>
    <div class="row-scroll sug" data-s="sug" role="group" aria-label="Used before" hidden></div>
    <div class="fl"><span id="xf-bl">Paper bill</span><div class="segc" role="radiogroup" aria-labelledby="xf-bl"><label><input type="radio" name="bill" value="1" ${v.bill ? 'checked' : ''}><span>I have it</span></label><label><input type="radio" name="bill" value="0" ${v.bill ? '' : 'checked'}><span>No bill yet</span></label></div></div>
    <p class="ferr" data-s="err" role="alert" hidden></p>
    <p class="hint" data-s="msg" role="status" hidden></p>
    <div class="sh-acts">${e0 ? `<button type="button" class="btn danger" data-s="delete">${icon('trash')}Delete</button>` : '<button type="button" class="btn" data-s="more">Save, add another</button>'}<span class="sp"></span><button type="submit" class="btn primary">Save</button></div>
  </form>`;
  const HINT = { Flight: 'Kochi to Chennai', Hotel: 'Hotel, 1 night', Cab: 'Airport to hotel', Food: 'Lunch', Phone: 'Roaming recharge' };
  openSheet(html, {
    label: e0 ? 'Expense' : 'Add expense',
    focus: e0 ? null : '#xf-amt',
    onMount(el) {
      const form = el.querySelector('form'), f = form.elements;
      const $ = k => el.querySelector(`[data-s="${k}"]`);
      const err = $('err');
      const showErr = (msg, field) => { err.textContent = msg; err.hidden = false; $('msg').hidden = true; field && field.focus(); };
      let cur = v.cur || 'INR';

      const curs = () => {
        const t = T(), c = t && t.cur;
        if (cur !== 'INR' && cur !== c) cur = 'INR';
        $('cur').innerHTML = ['INR', c].filter(Boolean).map(x => `<label><input type="radio" name="cur" value="${x}" ${cur === x ? 'checked' : ''}><span>${x === 'INR' ? '₹' : esc(x)}</span></label>`).join('');
        $('cur').classList.toggle('one', !c);
      };
      const head = () => {
        const t = T();
        $('sub').textContent = t ? [t.loose ? 'Other expenses' : t.place, tripDates(t)].filter(Boolean).join(', ') : 'Not part of a trip';
        el.querySelectorAll('[data-trip]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.trip === tid)));
      };
      const rateOf = () => { const t = T(); return (t && +t.rate) || parseFloat(f.rate.value.replace(/[^\d.]/g, '')) || 0; };
      const draw = () => {
        const t = T(), raw = f.amt.value, n = sumOf(raw.replace(/[+\-.\s]+$/, ''));
        const foreign = cur !== 'INR';
        $('rate').hidden = !(foreign && t && !(+t.rate > 0));
        $('rl').textContent = `1 ${cur} in rupees, for this trip`;
        $('conv').innerHTML = !raw.trim() ? '<span>Type the amount. Sums work too, like 1219+200.</span>'
          : n === null ? '<span>Use numbers only, like 1219+200.</span>'
            : foreign ? (rateOf() ? `<b>${esc(money(Math.round(n * rateOf())))}</b><span>1 ${esc(cur)} = ₹${rateOf()} for this trip</span>` : '<span>Enter the rate below</span>')
              : isSum(raw) ? `<b>${esc(money(n))}</b><span>added up for you</span>` : '<span>in rupees</span>';
      };
      const kind = () => (f.type.value === 'Other' ? f.own.value.trim() || 'Other' : f.type.value);
      const suggest = () => {
        const k = kind();
        $('own').hidden = f.type.value !== 'Other';
        f.what.placeholder = HINT[k] || 'What you paid for';
        const n = new Map((k === 'Food' ? ['Breakfast', 'Lunch', 'Dinner'] : []).map((x, i) => [x, 0.5 - i / 10]));
        for (const x of store.list('expense')) if (x.type === k && x.what && x.id !== id) n.set(x.what, (n.get(x.what) || 0) + 1);
        const list = [...n.entries()].sort((a, b) => b[1] - a[1]).slice(0, 4).map(x => x[0]);
        $('sug').hidden = !list.length;
        $('sug').innerHTML = list.map(x => `<button type="button" class="chip" data-what="${esc(x)}">${esc(x)}</button>`).join('');
      };
      curs(); head(); draw(); suggest();

      form.addEventListener('input', () => { err.hidden = true; draw(); });
      form.addEventListener('change', e => { if (e.target.name === 'cur') { cur = e.target.value; draw(); f.amt.focus(); } if (e.target.name === 'type') { suggest(); if (f.type.value === 'Other') f.own.focus(); } });
      form.addEventListener('click', e => {
        const b = e.target.closest('button');
        if (!b) return;
        if (b.dataset.what) { f.what.value = b.dataset.what; return; }
        if ('trip' in b.dataset) { tid = b.dataset.trip; if (!e0 && f.date.value === v.date) { f.date.value = dateFor(T()); v.date = f.date.value; } curs(); head(); draw(); return; }
        if (b.dataset.s === 'more') { if (save()) again(); return; }
        if (b.dataset.s === 'delete') {
          const snap = store.snapshot(e0.id);
          store.remove(e0.id);
          closeSheet();
          toast('Expense deleted', { actionLabel: 'Undo', action: () => store.restore(snap) });
        }
      });
      const save = () => {
        const n = sumOf(f.amt.value);
        if (n === null) { showErr(f.amt.value.trim() ? 'Use numbers only, like 1219+200.' : 'Type the amount.', f.amt); return null; }
        if (n <= 0) { showErr('The amount must be more than zero.', f.amt); return null; }
        const type = kind(), what = f.what.value.trim();
        if (type === 'Other' && !what) { showErr('Say what it was for.', f.what); return null; }
        if (!f.date.value) { showErr('Pick the date on the bill.', f.date); return null; }
        const t = T();
        const r = parseFloat(f.rate.value.replace(/[^\d.]/g, ''));
        if (cur !== 'INR' && t && !(+t.rate > 0) && r > 0) store.update(t.id, { rate: r });
        const fields = { trip_id: tid || null, date: f.date.value, type, what, cur, raw: f.amt.value.trim(), base: n, bill: f.bill.value === '1' };
        if (e0) { store.update(e0.id, fields); return e0; }
        return store.create('expense', fields);
      };
      const again = () => {
        f.amt.value = ''; f.what.value = ''; f.bill.value = '1'; f.rate.value = '';
        const s = tripSum(T());
        $('msg').hidden = false;
        $('msg').textContent = `Saved. ${T() ? `${tripName(T())} is now ${money(s.total)}.` : ''} Add the next one.`;
        curs(); draw(); suggest();
        f.amt.focus();
      };
      form.addEventListener('submit', e => {
        e.preventDefault();
        const r = save();
        if (!r) return;
        const x = store.get(r.id), a = amountOf(x, T());
        closeSheet();
        toast(`${e0 ? 'Saved' : 'Expense added'} · ${needsRate(x, T()) ? `${x.base} ${x.cur}` : money(a)}`, e0 ? {} : { actionLabel: 'Undo', action: () => store.remove(r.id) });
      });
    }
  });
}
