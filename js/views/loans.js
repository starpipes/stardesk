// Term loans: each loan in detail, outstanding "as on" any date, totals,
// sanction papers and an optional reminder before every EMI.
import * as store from '../store.js';
import { esc, icon, toast, openSheet } from '../ui.js';
import { todayYmd, addDays, addMonths, diffDays, parseYmd, dm, dmy, plural, MON_S } from '../dates.js';
import { pageHead, empty, financeTabs } from '../components.js';
import { fmtINR, fmtShort, parseAmount, amountInput } from '../money.js';
import { syncLinked, linkedTasks, undoable } from '../links.js';
import { docsHTML, mountDocs } from '../files.js';
import { BANKS, deleteWithFiles } from './facilities.js';

const st = { asOn: null, showClosed: false };

const monthLen = (y, m) => new Date(y, m + 1, 0).getDate();
const emiDateIn = (y, m, day) => `${y}-${String(m + 1).padStart(2, '0')}-${String(Math.min(day, monthLen(y, m))).padStart(2, '0')}`;
const my = s => { const d = parseYmd(s); return `${MON_S[d.getMonth()]} ${d.getFullYear()}`; };

export function lastEmiDate(l) {
  if (l.end_date) return l.end_date;
  if (l.start_date && l.tenure_months) return addMonths(l.start_date, l.tenure_months - 1, l.emi_day || +l.start_date.slice(8));
  return null;
}

// latest outstanding entered on or before the date
export function balanceAsOn(l, d) {
  const b = (l.balances || []).filter(x => x.as_on && x.as_on <= d).sort((x, y) => x.as_on.localeCompare(y.as_on)).pop();
  return b || null;
}

export function emisLeft(l, from) {
  const end = lastEmiDate(l);
  if (!end || !l.emi_day || end < from) return end ? 0 : null;
  let n = 0;
  const s = parseYmd(from);
  for (let y = s.getFullYear(), m = s.getMonth(); n < 600; m++) {
    if (m > 11) { m = 0; y++; }
    const d = emiDateIn(y, m, l.emi_day);
    if (d > end) break;
    if (d >= from && (!l.start_date || d >= l.start_date)) n++;
  }
  return n;
}

export function emisBetween(a, b) {
  const out = [];
  for (const l of store.list('loan')) {
    if (l.closed || !l.emi_day) continue;
    const end = lastEmiDate(l);
    const s = parseYmd(a);
    for (let y = s.getFullYear(), m = s.getMonth(), i = 0; i < 24; m++, i++) {
      if (m > 11) { m = 0; y++; }
      const d = emiDateIn(y, m, l.emi_day);
      if (d > b) break;
      if (d < a || (l.start_date && d < l.start_date) || (end && d > end)) continue;
      out.push({ date: d, rec: l, title: `EMI · ${l.lender || 'Loan'}`, sub: `${l.name || 'Term loan'}${l.emi_amount ? ' · ' + fmtShort(l.emi_amount) : ''}` });
    }
  }
  return out;
}

function nextEmi(l, from) {
  if (!l.emi_day) return null;
  const end = lastEmiDate(l);
  const s = parseYmd(from);
  for (let y = s.getFullYear(), m = s.getMonth(), i = 0; i < 600; m++, i++) {
    if (m > 11) { m = 0; y++; }
    const d = emiDateIn(y, m, l.emi_day);
    if (end && d > end) return null;
    if (d >= from && (!l.start_date || d >= l.start_date)) return d;
  }
  return null;
}

// one repeating task in My tasks, reminding the day before each EMI
export function syncEmi(l) {
  if (l.closed || !l.emi_reminder || !l.emi_day) { syncLinked(l, 'emi', null); return; }
  const today = todayYmd();
  const lastDone = linkedTasks(l, 'emi').filter(t => t.done).map(t => t.due_date).sort().pop();
  const due = nextEmi(l, lastDone && lastDone >= today ? addDays(lastDone, 1) : today);
  if (!due) { syncLinked(l, 'emi', null); return; }
  syncLinked(l, 'emi', {
    title: `EMI: ${l.lender || 'Loan'} ${l.name ? '· ' + l.name : ''}${l.emi_amount ? ' · ' + fmtShort(l.emi_amount) : ''}`.replace(/\s+/g, ' ').trim(),
    due_date: due, repeat: 'monthly', anchor: l.emi_day, remind: 'd1',
    category: 'Banking', priority: null,
    notes: `EMI ${fmtINR(l.emi_amount)} on day ${l.emi_day} of each month.${l.account_no ? ` Loan a/c ${l.account_no}.` : ''} Keep the balance ready in the account.`
  });
}

function loanCard(l, asOn) {
  const b = balanceAsOn(l, asOn);
  const base = +l.disbursed_amount || +l.sanction_amount || 0;
  const pct = b && base ? Math.max(0, Math.min(100, Math.round((1 - b.outstanding / base) * 100))) : null;
  const left = emisLeft(l, asOn);
  const end = lastEmiDate(l);
  const stale = b && diffDays(b.as_on, asOn) > 45;
  return `<button type="button" class="lcard${l.closed ? ' is-closed' : ''}" data-act="openLoan" data-id="${l.id}">
    <span class="lc-top"><span class="lc-who"><b>${esc(l.lender || 'Lender')}</b><small>${esc(l.name || 'Term loan')}</small></span>
      <span class="lc-amt"><b>${b ? esc(fmtShort(b.outstanding)) : '—'}</b><small>${b ? `as on ${esc(dm(b.as_on))}` : 'Outstanding not entered'}</small></span></span>
    ${pct !== null ? `<span class="prog" aria-hidden="true"><i style="width:${pct}%"></i></span>` : ''}
    <span class="lc-meta">${[
      `Sanctioned ${fmtShort(l.sanction_amount)}`,
      pct !== null ? `${pct}% repaid` : '',
      l.rate ? `${l.rate}%` : '',
      l.emi_amount ? `EMI ${fmtShort(l.emi_amount)}` : '',
      l.closed ? 'Closed' : (end ? `ends ${my(end)}${left !== null ? ` · ${plural(left, 'EMI')} left` : ''}` : '')
    ].filter(Boolean).map(esc).join(' · ')}</span>
    ${stale && !l.closed ? `<span class="dtag" style="background:var(--amb-s);color:var(--amb)">Last updated ${esc(dm(b.as_on))}</span>` : ''}
  </button>`;
}

export function render(ctx) {
  const today = ctx.today;
  if (!st.asOn) st.asOn = today;
  const asOn = st.asOn;
  const all = store.list('loan');
  const active = all.filter(l => !l.closed).sort((a, b) => (a.lender || '').localeCompare(b.lender || '') || (a.name || '').localeCompare(b.name || ''));
  const closed = all.filter(l => l.closed);
  const totSanc = active.reduce((s, l) => s + (+l.sanction_amount || 0), 0);
  const withBal = active.map(l => balanceAsOn(l, asOn)).filter(Boolean);
  const totOut = withBal.reduce((s, b) => s + (+b.outstanding || 0), 0);
  // repaid % uses the same base as each card (amount drawn, else sanctioned), and only loans that have a balance
  const totBase = active.filter(l => balanceAsOn(l, asOn)).reduce((s, l) => s + (+l.disbursed_amount || +l.sanction_amount || 0), 0);
  const repaidPct = totBase ? Math.max(0, Math.min(100, Math.round((1 - totOut / totBase) * 100))) : null;
  const totEmi = active.filter(l => { const e = lastEmiDate(l); return !e || e >= asOn; }).reduce((s, l) => s + (+l.emi_amount || 0), 0);
  const missing = active.length - withBal.length;
  const ndocs = all.reduce((s, l) => s + (l.documents || []).length, 0);

  let body;
  if (!all.length) body = `<div style="margin-top:18px">${empty('No term loans yet', 'Add each loan with its sanction, rate and EMI. Then enter the outstanding as on any date to see totals.', `<button type="button" class="btn sm primary" data-act="newLoan">${icon('plus')}Add a loan</button>`)}</div>`;
  else {
    body = `
    <div class="ason"><label class="fl"><span>Outstanding as on</span><input class="inp" type="date" id="ln-ason" value="${asOn}"></label>${asOn !== today ? '<button type="button" class="btn sm" data-act="asOnToday">Today</button>' : ''}<button type="button" class="btn sm" data-act="asOnMonthEnd">Last month end</button></div>
    <div class="sumrow">
      <div class="ttile big"><small>Total outstanding</small><b>${esc(fmtShort(totOut))}</b><span>${esc(fmtINR(totOut))} · as on ${esc(dmy(asOn))}</span></div>
      <div class="ttile" style="--c:var(--blu);--b:var(--blu-s)"><small>Total sanctioned</small><b>${esc(fmtShort(totSanc))}</b><span>${plural(active.length, 'active loan')}</span></div>
      <div class="ttile" style="--c:var(--rose);--b:var(--rose-s)"><small>Monthly EMIs</small><b>${esc(fmtShort(totEmi))}</b><span>${esc(fmtINR(totEmi))}</span></div>
      <div class="ttile" style="--c:var(--grn);--b:var(--grn-s)"><small>Repaid so far</small><b>${repaidPct === null ? '—' : repaidPct + '%'}</b><span>${missing && repaidPct !== null ? 'of loans with an outstanding' : 'of amount drawn'}</span></div>
    </div>
    ${missing ? `<div class="note">${icon('info')}<span>${plural(missing, 'loan')} ${missing === 1 ? 'has' : 'have'} no outstanding entered on or before ${esc(dmy(asOn))}, so ${missing === 1 ? 'it is' : 'they are'} not in the total.</span></div>` : ''}
    <div class="list" style="margin-top:16px">${active.map(l => loanCard(l, asOn)).join('')}</div>
    ${closed.length ? `<button type="button" class="btn ghost sm" data-act="toggleClosed" style="margin-top:14px">${st.showClosed ? 'Hide' : 'Show'} closed loans (${closed.length})</button>${st.showClosed ? `<div class="list" style="margin-top:10px">${closed.map(l => loanCard(l, asOn)).join('')}</div>` : ''}` : ''}
    ${ndocs ? `<p class="hint" style="margin-top:14px">${icon('clip')}<span>${plural(ndocs, 'document')} attached · all documents are listed under <a href="#/facilities" data-act="docsTab">Facilities</a></span></p>` : ''}`;
  }
  const sub = all.length ? `${fmtShort(totOut)} outstanding as on ${dm(asOn)} · ${plural(active.length, 'loan')}` : 'Each loan in detail, with outstanding as on any date';
  return `
  ${pageHead({ title: 'Term loans', sub, action: `<button type="button" class="hadd" data-act="newLoan" aria-label="Add loan">${icon('plus')}<span class="hide-phone">Add loan</span></button>` })}
  <div class="page narrow">${financeTabs('loans')}<div style="margin-top:6px">${body}</div></div>`;
}

export const actions = {
  newLoan() { openLoanForm(null); },
  openLoan(el) { openLoan(el.dataset.id); },
  asOnToday() { st.asOn = todayYmd(); return true; },
  asOnMonthEnd() { const t = todayYmd(); st.asOn = addDays(`${t.slice(0, 7)}-01`, -1); return true; },
  toggleClosed() { st.showClosed = !st.showClosed; return true; },
  docsTab() { sessionStorage.setItem('stardesk.factab', 'docs'); }
};
export function onChange(e, ctx) { if (e.target.id === 'ln-ason' && e.target.value) { st.asOn = e.target.value; ctx.render(); } }

// ---------- detail ----------
const kv = (k, v) => (v ? `<div><dt>${esc(k)}</dt><dd>${v}</dd></div>` : '');

export function openLoan(id, focusBal = false) {
  const l = store.get(id);
  if (!l) return;
  const today = todayYmd();
  const bals = (l.balances || []).slice().sort((a, b) => b.as_on.localeCompare(a.as_on));
  const cur = balanceAsOn(l, today) || bals[0];
  const end = lastEmiDate(l);
  const left = emisLeft(l, today);
  const html = `
  <div class="sh-top"><div><h2>${esc(l.lender || 'Term loan')}</h2><div class="sub">${esc([l.name, l.account_no ? 'A/c ' + l.account_no : ''].filter(Boolean).join(' · '))}</div></div><button type="button" class="ibtn" data-s="close" aria-label="Close">${icon('x')}</button></div>
  <div class="det-amt"><b>${cur ? esc(fmtINR(cur.outstanding)) : 'Outstanding not entered'}</b><span>${cur ? `outstanding as on ${esc(dmy(cur.as_on))}` : 'Add it below'}${l.closed ? ' · closed' : ''}</span></div>
  <dl class="kv">
    ${kv('Sanctioned', esc(fmtINR(l.sanction_amount)))}
    ${kv('Sanction date', esc(dmy(l.sanction_date)))}
    ${kv('Disbursed', l.disbursed_amount ? esc(fmtINR(l.disbursed_amount)) : '')}
    ${kv('Interest rate', l.rate ? esc(`${l.rate}% a year`) : '')}
    ${kv('EMI', l.emi_amount ? esc(`${fmtINR(l.emi_amount)}${l.emi_day ? `, on day ${l.emi_day}` : ''}`) : '')}
    ${kv('Tenure', l.tenure_months ? esc(`${l.tenure_months} months`) : '')}
    ${kv('First EMI', esc(dmy(l.start_date)))}
    ${kv('Last EMI', end ? esc(`${dmy(end)}${left !== null && !l.closed ? ` · ${plural(left, 'EMI')} left` : ''}`) : '')}
    ${kv('EMI reminder', l.emi_reminder && !l.closed ? 'The day before, in My tasks' : '')}
    ${kv('Security', esc(l.security || ''))}
  </dl>
  ${l.notes ? `<p class="det-notes">${esc(l.notes)}</p>` : ''}
  <div class="docs">
    <div class="docs-h"><b>Outstanding</b><span>${bals.length || ''}</span></div>
    <form class="bal-add" data-s="balform" novalidate>
      <label class="fl"><span>As on</span><input class="inp" type="date" name="as_on" value="${today}"></label>
      <label class="fl"><span>Outstanding (₹)</span><input class="inp" name="amt" id="lb-amt" inputmode="decimal" placeholder="e.g. 2.4 cr" autocomplete="off"></label>
      <button type="submit" class="btn primary">Add</button>
    </form>
    ${bals.length ? `<table class="bal"><thead><tr><th>As on</th><th>Outstanding</th><th>Change</th><th></th></tr></thead><tbody>${bals.map((b, i) => { const prev = bals[i + 1]; const ch = prev ? b.outstanding - prev.outstanding : null; return `<tr><td>${esc(dmy(b.as_on))}</td><td class="num">${esc(fmtINR(b.outstanding))}</td><td class="num ${ch < 0 ? 'down' : ch > 0 ? 'up' : ''}">${ch === null ? '' : esc((ch > 0 ? '+' : '') + fmtShort(ch))}</td><td><button type="button" class="ibtn sm" data-s="baldel" data-i="${esc(b.as_on)}|${b.outstanding}" aria-label="Remove the entry for ${esc(dmy(b.as_on))}">${icon('x')}</button></td></tr>`; }).join('')}</tbody></table>` : '<p class="hint" style="margin:6px 0 0">Enter the outstanding from the bank statement or loan account, as on its date.</p>'}
  </div>
  ${docsHTML(l, { title: 'Sanction letter and documents' })}
  <div class="sh-acts" style="margin-top:16px">
    <button type="button" class="btn danger" data-s="delete">${icon('trash')}Delete</button>
    <span class="sp"></span>
    <button type="button" class="btn" data-s="close-loan">${l.closed ? 'Reopen loan' : 'Mark closed'}</button>
    <button type="button" class="btn primary" data-s="edit">${icon('pencil')}Edit</button>
  </div>`;
  openSheet(html, {
    label: l.lender || 'Term loan',
    focus: focusBal ? '#lb-amt' : null,
    onMount(el) {
      mountDocs(el, id, () => openLoan(id));
      el.querySelector('[data-s="edit"]').addEventListener('click', () => openLoanForm(id));
      el.querySelector('[data-s="delete"]').addEventListener('click', () => deleteWithFiles(id, 'Loan deleted'));
      el.querySelector('[data-s="close-loan"]').addEventListener('click', () => {
        const was = !!store.get(id).closed;
        const { undo } = undoable(id, () => { const r = store.update(id, { closed: !was, closed_on: was ? null : todayYmd() }); syncEmi(r); });
        openLoan(id);
        toast(was ? 'Loan reopened' : 'Loan marked as closed', { actionLabel: 'Undo', action: () => { undo(); openLoan(id); } });
      });
      const form = el.querySelector('[data-s="balform"]');
      form.addEventListener('submit', e => {
        e.preventDefault();
        const as_on = form.elements.as_on.value;
        const amt = parseAmount(form.elements.amt.value);
        if (!as_on || amt === null || isNaN(amt) || amt < 0) { toast('Enter the date and the outstanding amount'); form.elements.amt.focus(); return; }
        const cur2 = store.get(id);
        const rest = (cur2.balances || []).filter(b => b.as_on !== as_on);
        const snap = store.snapshot(id);
        store.update(id, { balances: [...rest, { as_on, outstanding: amt }] });
        openLoan(id);
        toast(`Outstanding ${fmtShort(amt)} as on ${dm(as_on)}`, { actionLabel: 'Undo', action: () => { store.restore(snap); openLoan(id); } });
      });
      el.querySelectorAll('[data-s="baldel"]').forEach(b => b.addEventListener('click', () => {
        const [as_on, amt] = b.dataset.i.split('|');
        const snap = store.snapshot(id);
        const cur2 = store.get(id);
        store.update(id, { balances: (cur2.balances || []).filter(x => !(x.as_on === as_on && String(x.outstanding) === amt)) });
        openLoan(id);
        toast('Entry removed', { actionLabel: 'Undo', action: () => { store.restore(snap); openLoan(id); } });
      }));
    }
  });
}

// ---------- add / edit ----------
export function openLoanForm(id) {
  const l = id ? store.get(id) : null;
  if (id && !l) return;
  const today = todayYmd();
  const v = l ? { ...l } : { lender: '', name: '', account_no: '', sanction_amount: null, sanction_date: '', disbursed_amount: null, rate: '', tenure_months: '', emi_amount: null, emi_day: '', start_date: '', end_date: '', emi_reminder: true, security: '', notes: '' };
  const banks = [...new Set([...store.list('loan').map(x => x.lender), ...store.list('facility').map(x => x.bank), ...BANKS].filter(Boolean))];
  const amtField = (name, label, val, ph) => `<label class="fl"><span>${label}</span><input class="inp" name="${name}" inputmode="decimal" value="${esc(amountInput(val))}" placeholder="${ph}" autocomplete="off"><small class="hint amt-hint" data-amt="${name}" style="margin:0"></small></label>`;
  const html = `
  <form class="tf" novalidate>
    <div class="sh-top" style="margin-bottom:0"><h2>${l ? 'Edit loan' : 'Add a term loan'}</h2><button type="button" class="ibtn" data-s="close" aria-label="Close">${icon('x')}</button></div>
    <div class="grid2">
      <label class="fl"><span>Lender</span><input class="inp" name="lender" id="lf-lender" list="lf-banks" value="${esc(v.lender)}" placeholder="e.g. State Bank of India" autocomplete="off"><datalist id="lf-banks">${banks.map(b => `<option value="${esc(b)}"></option>`).join('')}</datalist></label>
      <label class="fl"><span>Loan for</span><input class="inp" name="name" value="${esc(v.name || '')}" placeholder="e.g. Machinery, Minalur plant" autocomplete="off"></label>
    </div>
    <div class="grid2">
      ${amtField('sanction_amount', 'Sanctioned (₹)', v.sanction_amount, 'e.g. 5 cr')}
      <label class="fl"><span>Sanction date</span><input class="inp" type="date" name="sanction_date" value="${v.sanction_date || ''}"></label>
    </div>
    <div class="grid2">
      ${amtField('disbursed_amount', 'Disbursed (₹)', v.disbursed_amount, 'Optional')}
      <label class="fl"><span>Loan account no.</span><input class="inp" name="account_no" value="${esc(v.account_no || '')}" placeholder="Optional" autocomplete="off"></label>
    </div>
    <div class="grid2">
      <label class="fl"><span>Interest rate (% a year)</span><input class="inp" name="rate" inputmode="decimal" value="${esc(v.rate || '')}" placeholder="e.g. 9.25" autocomplete="off"></label>
      <label class="fl"><span>Tenure (months)</span><input class="inp" name="tenure_months" inputmode="numeric" value="${esc(v.tenure_months || '')}" placeholder="e.g. 84" autocomplete="off"></label>
    </div>
    <div class="grid2">
      ${amtField('emi_amount', 'EMI (₹)', v.emi_amount, 'e.g. 7.5 L')}
      <label class="fl"><span>EMI day of month</span><input class="inp" name="emi_day" type="number" min="1" max="31" inputmode="numeric" value="${esc(v.emi_day || '')}" placeholder="e.g. 5"></label>
    </div>
    <div class="grid2">
      <label class="fl"><span>First EMI date</span><input class="inp" type="date" name="start_date" value="${v.start_date || ''}"></label>
      <label class="fl"><span>Last EMI date</span><input class="inp" type="date" name="end_date" value="${v.end_date || ''}"><small class="hint" style="margin:0">Left empty, it is worked out from the tenure</small></label>
    </div>
    ${l ? '' : `<div class="grid2">
      ${amtField('open_amt', 'Outstanding now (₹)', null, 'Optional')}
      <label class="fl"><span>As on</span><input class="inp" type="date" name="open_on" value="${today}"></label>
    </div>`}
    <label class="chk-line"><input type="checkbox" name="emi_reminder" ${v.emi_reminder ? 'checked' : ''}><span>Remind me the day before each EMI (adds a monthly task to My tasks)</span></label>
    <label class="fl"><span>Security</span><input class="inp" name="security" value="${esc(v.security || '')}" placeholder="Optional, e.g. hypothecation of machinery" autocomplete="off"></label>
    <label class="fl"><span>Notes</span><textarea class="inp" name="notes" rows="2" placeholder="Moratorium, covenants, contact at the bank…">${esc(v.notes || '')}</textarea></label>
    <p class="ferr" data-s="err" role="alert" hidden></p>
    <div class="sh-acts">
      <span class="sp"></span>
      <button type="button" class="btn" data-s="${l ? 'back' : 'close'}">${l ? 'Back' : 'Cancel'}</button>
      <button type="submit" class="btn primary">${l ? 'Save' : 'Add loan'}</button>
    </div>
  </form>`;
  openSheet(html, {
    label: l ? 'Edit loan' : 'Add a term loan',
    focus: l ? null : '#lf-lender',
    onMount(el) {
      const form = el.querySelector('form');
      const fe = form.elements;
      const err = el.querySelector('[data-s="err"]');
      el.querySelectorAll('[data-amt]').forEach(h => {
        const inp = fe[h.dataset.amt];
        const show = () => { const n = parseAmount(inp.value); h.textContent = n === null ? '' : isNaN(n) ? 'Type a number, e.g. 5 cr or 50 L' : `${fmtINR(n)} · ${fmtShort(n)}`; h.classList.toggle('red', !!inp.value && isNaN(n)); };
        show(); inp.addEventListener('input', show);
      });
      fe.start_date.addEventListener('change', () => { if (fe.start_date.value && !fe.emi_day.value) fe.emi_day.value = +fe.start_date.value.slice(8); });
      const back = el.querySelector('[data-s="back"]');
      if (back) back.addEventListener('click', () => openLoan(id));
      form.addEventListener('submit', e => {
        e.preventDefault();
        const showErr = (msg, field) => { err.textContent = msg; err.hidden = false; field && field.focus(); };
        const num = x => { const n = parseFloat(String(x).replace(/[^\d.]/g, '')); return isNaN(n) ? null : n; };
        const fields = {
          lender: fe.lender.value.trim(), name: fe.name.value.trim(), account_no: fe.account_no.value.trim(),
          sanction_amount: parseAmount(fe.sanction_amount.value), sanction_date: fe.sanction_date.value || null,
          disbursed_amount: parseAmount(fe.disbursed_amount.value), rate: num(fe.rate.value), tenure_months: num(fe.tenure_months.value),
          emi_amount: parseAmount(fe.emi_amount.value), emi_day: num(fe.emi_day.value), start_date: fe.start_date.value || null, end_date: fe.end_date.value || null,
          emi_reminder: fe.emi_reminder.checked, security: fe.security.value.trim(), notes: fe.notes.value.trim()
        };
        if (!fields.lender) return showErr('Type the lender.', fe.lender);
        if (fields.sanction_amount === null || isNaN(fields.sanction_amount) || fields.sanction_amount <= 0) return showErr('Type the sanctioned amount, e.g. 5 cr.', fe.sanction_amount);
        for (const k of ['disbursed_amount', 'emi_amount']) if (fields[k] !== null && isNaN(fields[k])) return showErr('Check the amounts: type numbers like 7.5 L or 750000.', fe[k]);
        if (fields.emi_day !== null && (fields.emi_day < 1 || fields.emi_day > 31)) return showErr('The EMI day must be between 1 and 31.', fe.emi_day);
        if (fields.emi_reminder && !fields.emi_day) return showErr('Add the EMI day of the month for the reminder, or untick the reminder.', fe.emi_day);
        if (fields.start_date && fields.end_date && fields.end_date < fields.start_date) return showErr('The last EMI date is before the first.', fe.end_date);
        if (fields.emi_day) fields.emi_day = Math.round(fields.emi_day);
        if (fields.tenure_months) fields.tenure_months = Math.round(fields.tenure_months);
        if (l) { const r = store.update(l.id, fields); syncEmi(r); toast('Saved'); openLoan(l.id); return; }
        const balances = [];
        const oa = parseAmount(fe.open_amt.value);
        if (oa !== null && !isNaN(oa) && fe.open_on.value) balances.push({ as_on: fe.open_on.value, outstanding: oa });
        const r = store.create('loan', { ...fields, balances, documents: [], closed: false });
        syncEmi(r);
        toast(`Loan added${r.emi_reminder ? ' · EMI reminder on' : ''}`);
        openLoan(r.id, !balances.length);
      });
    }
  });
}
