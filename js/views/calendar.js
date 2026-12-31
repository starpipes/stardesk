// Calendar: a colourful month with holidays, events, tasks, work due dates,
// facility renewals, loan EMIs and branch visits. Holidays can be added or imported.
import * as store from '../store.js';
import { esc, icon, toast, openSheet, closeSheet } from '../ui.js';
import { todayYmd, addDays, addMonths, startOfWeek, parseYmd, diffDays, ymd, dm, fmtDate, fmtTime, longDate, plural, DOW_S, MON_S, MON_L } from '../dates.js';
import { computeRemindAt } from '../tasks.js';
import { taskRow, pageHead } from '../components.js';
import { openTaskSheet } from '../sheets.js';
import { maybeAsk } from '../reminders.js';
import { pickerHTML } from '../picker.js';
import { excelToText } from '../xlsx.js';
import { person } from '../people.js';
import { pointDaysBetween, namesLabel } from '../pointsdata.js';
import { openWorkSheet, isLate } from './team.js';
import { renewalsBetween, openFacility } from './facilities.js';
import { emisBetween, openLoan } from './loans.js';
import { openVisitSheet, visitTitle } from './claims.js';
import { openTripSheet } from './trips.js';
import { tripDaysBetween, dayOf } from '../trips.js';
import { duesBetween, statusOf, CKINDS, ckindOf } from '../compliance.js';
import { expiriesBetween } from '../documents.js';
import { openDocument } from './documents.js';
import { showMonth } from './compliance.js';
import { leaveDays, leaveOn, leavesInMonth, monthTotal, leaveTotal, skippedText, rangeText, fmtN } from '../leaves.js';
import { tagClass } from '../holidays.js';
import { eventsBetween, isOn as googleOn } from '../gcal.js';
import { openGoogle, googleLine } from './gcal.js';

export const SRC = {
  holiday: ['Holidays', 'var(--red)', 'var(--red-s)'],
  event: ['Events', 'var(--grn)', 'var(--grn-s)'],
  google: ['Google', 'var(--lime)', 'var(--lime-s)'],
  func: ['Functions', 'var(--rose)', 'var(--rose-s)'],
  task: ['To do', 'var(--or)', 'var(--or-s)'],
  work: ['Team work', 'var(--blu)', 'var(--blu-s)'],
  points: ['PFD', 'var(--pur)', 'var(--pur-s)'],
  renewal: ['Renewals', 'var(--amb)', 'var(--amb-s)'],
  compliance: ['Compliance', 'var(--slate)', 'var(--slate-s)'],
  emi: ['EMIs', 'var(--rose)', 'var(--rose-s)'],
  visit: ['Visits', 'var(--teal)', 'var(--teal-s)'],
  leave: ['Leaves', 'var(--mu)', 'var(--sf2)']
};
export const EVENT_COLORS = {
  green: ['var(--grn)', 'var(--grn-s)'], blue: ['var(--blu)', 'var(--blu-s)'], violet: ['var(--pur)', 'var(--pur-s)'], teal: ['var(--teal)', 'var(--teal-s)'],
  amber: ['var(--amb)', 'var(--amb-s)'], rose: ['var(--rose)', 'var(--rose-s)'], slate: ['var(--slate)', 'var(--slate-s)']
};
const EV_REMIND = [['none', 'No reminder'], ['at', 'At the time'], ['m15', '15 minutes before'], ['h1', '1 hour before'], ['d1', 'The day before, same time'], ['d1am', 'The day before, 9:30 AM']];

const st = { month: null, sel: null, hide: new Set() };

export const holidayOn = d => store.list('holiday').filter(h => h.date === d);
export function holidaysBetween(a, b) { return store.list('holiday').filter(h => h.date >= a && h.date <= b).sort((x, y) => x.date.localeCompare(y.date)); }

// Everything on the calendar between two dates (inclusive), newest data each time.
export function itemsBetween(a, b, today = todayYmd()) {
  const out = [];
  const inR = d => d && d >= a && d <= b;
  for (const h of store.list('holiday')) if (inR(h.date)) out.push({ src: 'holiday', date: h.date, id: h.id, title: h.name, sub: h.note ? `Holiday · ${h.note}` : 'Holiday' });
  // hidden reminder events (points, compliance, documents) show as their own items instead
  for (const e of store.list('event')) if (inR(e.date) && !e.auto) {
    const sub = [e.end_time ? `until ${fmtTime(e.end_time)}` : '', e.place || '', (e.notes || '').split('\n')[0]].filter(Boolean).join(' · ');
    // weddings, receptions and other functions have their own colour
    if (e.type === 'function') { out.push({ src: 'func', date: e.date, id: e.id, time: e.time, title: e.title, sub: sub || 'Function' }); continue; }
    const c = EVENT_COLORS[e.color] || EVENT_COLORS.green;
    out.push({ src: 'event', date: e.date, id: e.id, time: e.time, title: e.title, sub: sub || 'Event', fg: c[0], bg: c[1] });
  }
  for (const g of eventsBetween(a, b)) out.push({ src: 'google', ...g });
  for (const [d, lv] of leaveOn(a, b)) out.push({ src: 'leave', date: d, id: lv.id, half: lv.half, title: lv.half ? 'Half-day leave' : 'Leave', sub: lv.note || (lv.half ? 'Half day' : 'Full day') });
  // a work follow-up or EMI task falls on the same day as the item it belongs to, so show that item only
  for (const t of store.list('task')) if (inR(t.due_date) && !(t.link && (t.link.role === 'followup' || t.link.role === 'emi'))) out.push({ src: 'task', date: t.due_date, id: t.id, time: t.due_time, title: t.title, done: !!t.done, task: t });
  for (const w of store.list('work')) if (inR(w.due_date) && w.status !== 'done') {
    const p = person(w.person_id);
    out.push({ src: 'work', date: w.due_date, id: w.id, title: w.title, sub: `Due from ${p ? p.name : 'team'}${isLate(w, today) ? ' · overdue' : ''}` });
  }
  for (const r of renewalsBetween(a, b)) out.push({ src: 'renewal', date: r.date, id: r.rec.id, title: r.title, sub: r.sub });
  for (const x of expiriesBetween(a, b)) out.push({ src: 'renewal', date: x.date, id: x.rec.id, doc: true, title: x.title, sub: x.sub });
  for (const c of duesBetween(a, b)) {
    const [s, words] = statusOf(c, today);
    out.push({ src: 'compliance', date: c.date, id: c.rule.id, done: !!c.done, title: c.rule.name, sub: [CKINDS[ckindOf(c.rule)][0], c.rule.what ? `${c.rule.what} ${c.label}`.trim() : c.label, s === 'soon' ? '' : words.toLowerCase()].filter(Boolean).join(' · ') });
  }
  for (const e of emisBetween(a, b)) out.push({ src: 'emi', date: e.date, id: e.rec.id, title: e.title, sub: e.sub });
  for (const v of store.list('visit')) if (inR(v.date)) out.push({ src: 'visit', date: v.date, id: v.id, title: visitTitle(v), sub: v.purpose || 'Local visit' });
  for (const x of tripDaysBetween(a, b)) out.push({ src: 'visit', date: x.date, id: x.trip.id, trip: true, first: x.date === x.trip.from, title: `${x.trip.place} trip`, sub: [x.trip.purpose, dayOf(x.trip, x.date)].filter(Boolean).join(' · ') || 'Outstation trip' });
  for (const d of pointDaysBetween(a, b)) out.push({ src: 'points', date: d.date, id: d.people[0] || '', time: d.remind ? '10:00' : null, title: `PFD with ${namesLabel(d.people)}`, sub: `Discuss ${d.count === 1 ? '1 point' : d.count + ' points'}${d.date < today ? ' · overdue' : ''}` });
  const rank = { holiday: 0, leave: 1, func: 2, event: 2, google: 2, renewal: 3, compliance: 4, emi: 5, work: 6, points: 7, visit: 8, task: 9 };
  return out.sort((x, y) => x.date.localeCompare(y.date) || rank[x.src] - rank[y.src] || (x.time ? 1 : 0) - (y.time ? 1 : 0) || (x.time || '').localeCompare(y.time || ''));
}

const colorOf = it => (it.fg ? [it.fg, it.bg] : [SRC[it.src][1], SRC[it.src][2]]);

function cell(d, items, ctx) {
  const dd = parseYmd(d);
  const out = d.slice(0, 7) !== st.month;
  const hol = items.filter(i => i.src === 'holiday');
  const rest = items.filter(i => i.src !== 'holiday' && !st.hide.has(i.src) && !i.done);
  const showHol = hol.length && !st.hide.has('holiday');
  // a leave day is striped: the whole cell, or the lower half for a half day
  const lv = rest.find(i => i.src === 'leave');
  const cls = ['cd', out ? 'out' : '', d === ctx.today ? 'today' : '', dd.getDay() === 0 ? 'sun' : '', showHol ? 'hol' : '', lv ? (lv.half ? 'lvh' : 'lv') : ''].filter(Boolean).join(' ');
  const others = rest.filter(i => i.src !== 'leave').length;
  const label = `${longDate(d)}${showHol ? ', ' + hol.map(h => h.title).join(', ') : ''}${lv ? `, ${lv.title}` : ''}${others ? `, ${plural(others, 'item')}` : ''}`;
  let inner;
  if (ctx.wide) {
    const max = showHol ? 2 : 3;
    inner = `${showHol ? `<span class="cd-hol">${esc(hol[0].title)}</span>` : ''}<span class="cd-items">${rest.slice(0, max).map(i => {
      if (i.src === 'leave') return `<span class="cd-lv">${i.half ? '½ LEAVE' : 'LEAVE'}</span>`;
      const [fg, bg] = colorOf(i);
      return `<span class="cd-it" style="--c:${fg};--b:${bg}">${i.src === 'func' ? icon('gift') : ''}${i.time ? `<b>${esc(fmtTime(i.time).replace(':00', '').replace(' ', '').toLowerCase())}</b> ` : ''}${esc(i.title)}</span>`;
    }).join('')}${rest.length > max ? `<span class="cd-more">+${rest.length - max} more</span>` : ''}</span>`;
  } else {
    const kinds = [...new Set(rest.filter(i => i.src !== 'leave').map(i => (i.fg ? i.fg : SRC[i.src][1])))].slice(0, 4);
    inner = `<span class="cd-dots">${kinds.map(c => `<i style="background:${c}"></i>`).join('')}</span>`;
  }
  return `<button type="button" class="${cls}" data-act="pick" data-d="${d}" aria-pressed="${d === st.sel}" aria-label="${esc(label)}"><span class="cd-n">${dd.getDate()}</span>${inner}</button>`;
}

function agendaRow(it, today) {
  if (it.src === 'task') return taskRow(it.task, { mode: 'time', today });
  const [fg, bg] = colorOf(it);
  const kind = { holiday: 'Holiday', event: 'Event', google: it.kind, func: 'Function', leave: it.half ? 'Half day' : 'Leave', work: 'Work due', points: 'PFD', renewal: it.doc ? 'Ends' : 'Renewal', compliance: it.done ? 'Done' : 'Due', emi: 'EMI', visit: it.trip ? 'Trip' : 'Visit' }[it.src];
  return `<button type="button" class="ag${it.done ? ' ag-done' : ''}${it.src === 'leave' ? ' ag-lv' : ''}" data-act="openItem" data-src="${it.src}" data-id="${it.id}" data-d="${it.date}"${it.doc ? ' data-doc="1"' : ''}${it.trip ? ' data-trip="1"' : ''} style="--c:${fg};--b:${bg}">
    <span class="ag-k">${it.time ? esc(fmtTime(it.time)) : esc(kind)}</span>
    <span class="ag-tx"><b>${esc(it.title)}</b>${it.sub ? `<small>${esc(it.sub)}</small>` : ''}</span>${icon('right')}</button>`;
}

export function render(ctx) {
  const today = ctx.today;
  if (!st.sel) st.sel = today;
  if (!st.month) st.month = st.sel.slice(0, 7);
  const first = `${st.month}-01`;
  const fd = parseYmd(first);
  const daysIn = new Date(fd.getFullYear(), fd.getMonth() + 1, 0).getDate();
  const start = startOfWeek(first);
  const weeks = Math.ceil((diffDays(start, first) + daysIn) / 7);
  const end = addDays(start, weeks * 7 - 1);
  const items = itemsBetween(start, end, today);
  const byDay = new Map();
  for (const it of items) { if (!byDay.has(it.date)) byDay.set(it.date, []); byDay.get(it.date).push(it); }

  const cells = [];
  for (let i = 0; i < weeks * 7; i++) { const d = addDays(start, i); cells.push(cell(d, byDay.get(d) || [], ctx)); }

  const monthItems = items.filter(i => i.date.slice(0, 7) === st.month);
  const cnt = k => (k === 'leave' ? monthTotal(st.month) : monthItems.filter(i => i.src === k && !i.done && (i.first !== false || i.date === first)).length);
  const legend = Object.entries(SRC).filter(([k]) => k !== 'google' || googleOn()).map(([k, [l, fg]]) => `<button type="button" class="chip lg" data-act="src" data-v="${k}" aria-pressed="${!st.hide.has(k)}"><i style="background:${fg}"${k === 'leave' ? ' class="sw-lv"' : ''}></i>${l}${cnt(k) ? ` <span class="n">${fmtN(cnt(k))}</span>` : ''}</button>`).join('');

  // the selected day
  const dayItems = itemsBetween(st.sel, st.sel, today);
  const dayHol = dayItems.filter(i => i.src === 'holiday');
  const dayRest = dayItems.filter(i => i.src !== 'holiday');
  const selD = parseYmd(st.sel);
  const n = diffDays(today, st.sel);
  const dayTitle = n === 0 ? `Today · ${dm(st.sel)}` : n === 1 ? `Tomorrow · ${dm(st.sel)}` : fmtDate(st.sel);
  const agenda = `<section class="side-card agenda" aria-labelledby="ag-h">
      <div class="sh"><h2 id="ag-h">${esc(dayTitle)}</h2><button type="button" class="btn sm" data-act="add">${icon('plus')}Add</button></div>
      ${dayHol.length ? dayHol.map(h => `<button type="button" class="ag-hol" data-act="openItem" data-src="holiday" data-id="${h.id}">${icon('flag')}<span><b>${esc(h.title)}</b><small>${esc(h.sub)}</small></span></button>`).join('') : ''}
      ${dayRest.length ? `<div class="list ag-list">${dayRest.map(it => agendaRow(it, today)).join('')}</div>`
        : `<p class="hint" style="margin-top:12px">${selD.getDay() === 0 && !dayHol.length ? 'Sunday. ' : ''}Nothing on this day.</p>`}
    </section>`;

  // holidays are managed from the Holidays button and Settings; the page only names the next one
  const nextHol = holidaysBetween(today, addDays(today, 400))[0];
  const sub = nextHol ? `Next holiday: ${nextHol.name} · ${fmtDate(nextHol.date)}` : 'Holidays, events, due dates and visits in one place';
  const isThisMonth = st.month === today.slice(0, 7);
  return `
  ${pageHead({ title: 'Calendar', sub, action: `<button type="button" class="hadd" data-act="add" aria-label="Add to calendar">${icon('plus')}<span class="hide-phone">Add</span></button>` })}
  <div class="page">
    <div class="cols cal-cols">
      <div class="stack">
        <section aria-label="Month">
          <div class="wk-head">
            <span class="cal-title">${MON_L[fd.getMonth()]} ${fd.getFullYear()}</span>
            <span class="wk-nav">
              ${!isThisMonth || st.sel !== today ? '<button type="button" class="btn sm" data-act="goToday">Today</button>' : ''}
              <button type="button" class="btn sm hide-phone" data-act="holidays">${icon('flag')}Holidays</button>
              <button type="button" class="ibtn" data-act="month" data-n="-1" aria-label="Previous month">${icon('left')}</button>
              <button type="button" class="ibtn" data-act="month" data-n="1" aria-label="Next month">${icon('right')}</button>
            </span>
          </div>
          <div class="row-scroll legend" role="group" aria-label="Show on the calendar">${legend}</div>
          <div class="cal${ctx.wide ? ' wide' : ''}">
            <div class="cal-dow" aria-hidden="true">${['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((d, i) => `<span${i === 6 ? ' class="sun"' : ''}>${d}</span>`).join('')}</div>
            <div class="cal-grid">${cells.join('')}</div>
          </div>
          ${googleLine(first, addDays(first, daysIn - 1))}
        </section>
        ${ctx.wide ? '' : agenda + leavesCard()}
      </div>
      ${ctx.wide ? `<div class="stack">${agenda}${leavesCard()}</div>` : ''}
    </div>
  </div>`;
}

// Leaves: this month's days, each leave, and the year by month to check against the payslip.
function leavesCard() {
  const m = st.month;
  const y = +m.slice(0, 4);
  const fd = parseYmd(`${m}-01`);
  const rows = leavesInMonth(m);
  const total = monthTotal(m);
  const months = MON_S.map((name, i) => { const ym = `${y}-${String(i + 1).padStart(2, '0')}`; return [ym, name, monthTotal(ym)]; });
  const year = months.reduce((s, x) => s + x[2], 0);
  return `<section class="side-card lv-card" aria-labelledby="lv-h">
      <div class="sh"><h2 id="lv-h">Leaves</h2><button type="button" class="btn sm" data-act="addLeave">${icon('plus')}Add leave</button></div>
      <div class="lv-k">${esc(MON_L[fd.getMonth()].toUpperCase())} ${y}</div>
      <div class="lv-big">${fmtN(total)} <small>${total === 1 ? 'DAY' : total === 0.5 ? 'DAY' : 'DAYS'}</small></div>
      ${rows.length ? `<div class="lv-rows">${rows.map(({ l, n }) => {
        const sk = skippedText(l);
        const sub = [l.half ? 'Half day' : (n === 1 && !sk ? 'Full day' : ''), sk, l.note || ''].filter(Boolean).join(' · ');
        return `<button type="button" class="lvrow" data-act="openItem" data-src="leave" data-id="${l.id}"><span><b>${esc(rangeText(l))}</b>${sub ? `<small>${esc(sub)}</small>` : ''}</span><span class="n">${fmtN(n)}</span></button>`;
      }).join('')}</div>` : '<p class="hint" style="margin-top:8px">No leave this month.</p>'}
      <div class="lv-k" style="margin-top:18px">${y} BY MONTH · CHECK WITH PAYSLIP</div>
      <div class="lv-months">${months.map(([ym, name, n]) => `<button type="button" class="${ym === m ? 'cur' : ''}${n ? '' : ' zero'}" data-act="lvMonth" data-m="${ym}" aria-label="${esc(MON_L[+ym.slice(5) - 1])}: ${fmtN(n)} days">${name.toUpperCase()}<b>${fmtN(n)}</b></button>`).join('')}</div>
      <p class="hint" style="margin-top:10px">Year total: <b>${fmtN(year)} ${year === 1 ? 'day' : 'days'}</b>. Sundays and holidays inside a leave are not counted.</p>
    </section>`;
}

function openAddChooser() {
  const d = st.sel || todayYmd();
  const html = `
  <div class="sh-top"><div><h2>Add to ${esc(fmtDate(d))}</h2><div class="sub">Pick what to add</div></div><button type="button" class="ibtn" data-s="close" aria-label="Close">${icon('x')}</button></div>
  <div class="opts">
    <button type="button" class="opt" data-s="o" data-v="task"><span class="opt-l"><span class="tile t-blue">${icon('tasks')}</span>Task</span><small>goes into To do</small></button>
    <button type="button" class="opt" data-s="o" data-v="event"><span class="opt-l"><span class="tile t-green">${icon('calendar')}</span>Event or meeting</span><small>with a time</small></button>
    <button type="button" class="opt" data-s="o" data-v="func"><span class="opt-l"><span class="tile t-rose">${icon('gift')}</span>Function</span><small>wedding, reception</small></button>
    <button type="button" class="opt" data-s="o" data-v="leave"><span class="opt-l"><span class="tile t-slate">${icon('palm')}</span>Leave</span><small>full or half day</small></button>
    <button type="button" class="opt" data-s="o" data-v="holiday"><span class="opt-l"><span class="tile t-red">${icon('flag')}</span>Holiday</span><small>office closed</small></button>
    <button type="button" class="opt" data-s="o" data-v="visit"><span class="opt-l"><span class="tile t-teal">${icon('pin')}</span>Local visit</span><small>goes into claims</small></button>
    <button type="button" class="opt" data-s="o" data-v="trip"><span class="opt-l"><span class="tile t-amber">${icon('plane')}</span>Outstation trip</span><small>flight, cab, hotel, food</small></button>
    <button type="button" class="opt" data-s="o" data-v="work"><span class="opt-l"><span class="tile t-violet">${icon('team')}</span>Work for the team</span><small>due this day</small></button>
  </div>`;
  openSheet(html, {
    label: 'Add to calendar',
    onMount(el) {
      el.querySelectorAll('[data-s="o"]').forEach(b => b.addEventListener('click', () => {
        const v = b.dataset.v;
        if (v === 'task') openTaskSheet(null, { due_date: d });
        if (v === 'event') openEventSheet(null, { date: d });
        if (v === 'func') openEventSheet(null, { date: d, type: 'function' });
        if (v === 'leave') openLeaveSheet(null, { date: d });
        if (v === 'holiday') openHolidaySheet(null, { date: d });
        if (v === 'visit') openVisitSheet(null, { date: d });
        if (v === 'trip') openTripSheet(null, { date: d });
        if (v === 'work') openWorkSheet(null, { due_date: d });
      }));
    }
  });
}

export const actions = {
  pick(el) { st.sel = el.dataset.d; if (st.sel.slice(0, 7) !== st.month) st.month = st.sel.slice(0, 7); return true; },
  goDay(el) { st.sel = el.dataset.d; st.month = st.sel.slice(0, 7); window.scrollTo({ top: 0, behavior: 'smooth' }); return true; },
  month(el) {
    st.month = addMonths(`${st.month}-01`, +el.dataset.n, 1).slice(0, 7);
    const t = todayYmd();
    st.sel = t.slice(0, 7) === st.month ? t : `${st.month}-01`;
    return true;
  },
  goToday() { st.sel = todayYmd(); st.month = st.sel.slice(0, 7); return true; },
  src(el) { const k = el.dataset.v; if (st.hide.has(k)) st.hide.delete(k); else st.hide.add(k); return true; },
  add() { openAddChooser(); },
  holidays() { openHolidayManager(); },
  addLeave() { openLeaveSheet(null, { date: st.sel }); },
  lvMonth(el) { st.month = el.dataset.m; const t = todayYmd(); st.sel = t.slice(0, 7) === st.month ? t : `${st.month}-01`; return true; },
  addHol() { openHolidaySheet(null, { date: st.sel }); },
  importHol() { openImportSheet(); },
  openItem(el) {
    const id = el.dataset.id;
    ({
      holiday: () => openHolidaySheet(id),
      event: () => openEventSheet(id),
      func: () => openEventSheet(id),
      google: () => openGoogle(id),
      leave: () => openLeaveSheet(id),
      work: () => openWorkSheet(id),
      renewal: () => (el.dataset.doc ? openDocument(id) : openFacility(id)),
      compliance: () => { showMonth(el.dataset.d.slice(0, 7)); location.hash = '#/facilities/compliance'; },
      emi: () => openLoan(id),
      visit: () => { if (el.dataset.trip) location.hash = `#/claims/trip/${id}`; else openVisitSheet(id); },
      points: () => { location.hash = id ? `#/points/${id}` : '#/points'; }
    }[el.dataset.src] || (() => {}))();
  }
};

export function showDay(d) { st.sel = d; st.month = d.slice(0, 7); }

// ---------- leaves: full days (from–to) or a half day ----------
export function openLeaveSheet(id, defaults = {}) {
  const l = id ? store.get(id) : null;
  if (id && !l) return;
  const d0 = defaults.date || todayYmd();
  const v = l ? { ...l } : { from: d0, to: d0, half: false, note: '' };
  let half = !!v.half;
  const html = `
  <form class="tf" novalidate>
    <div class="sh-top" style="margin-bottom:0"><div><h2>${l ? 'Leave' : 'Add leave'}</h2><div class="sub">Sundays and holidays inside are not counted</div></div><button type="button" class="ibtn" data-s="close" aria-label="Close">${icon('x')}</button></div>
    <div class="segc lv-seg" role="radiogroup" aria-label="Full days or half day">
      <label><input type="radio" name="half" value="0" ${half ? '' : 'checked'}><span>Full days</span></label>
      <label><input type="radio" name="half" value="1" ${half ? 'checked' : ''}><span>Half day</span></label>
    </div>
    <div class="grid2" data-s="range">
      <label class="fl"><span>From</span><input class="inp" type="date" name="from" value="${v.from || ''}"></label>
      <label class="fl"><span>To</span><input class="inp" type="date" name="to" value="${v.half ? v.from : v.to || v.from || ''}"></label>
    </div>
    <label class="fl" data-s="one"><span>Date</span><input class="inp" type="date" name="day" value="${v.from || ''}"></label>
    <div class="lv-count" data-s="count" aria-live="polite"></div>
    <label class="fl"><span>Note</span><input class="inp" name="note" value="${esc(v.note || '')}" placeholder="Optional, e.g. Family function, Hospital" autocomplete="off"></label>
    <p class="ferr" data-s="err" role="alert" hidden></p>
    <div class="sh-acts">
      ${l ? `<button type="button" class="btn danger" data-s="delete">${icon('trash')}Delete</button>` : ''}
      <span class="sp"></span>
      <button type="button" class="btn" data-s="close">Cancel</button>
      <button type="submit" class="btn primary">${l ? 'Save' : 'Add leave'}</button>
    </div>
  </form>`;
  openSheet(html, {
    label: l ? 'Leave' : 'Add leave',
    onMount(el) {
      const form = el.querySelector('form');
      const f = form.elements;
      const err = el.querySelector('[data-s="err"]');
      const count = el.querySelector('[data-s="count"]');
      const range = el.querySelector('[data-s="range"]');
      const one = el.querySelector('[data-s="one"]');
      const cur = () => (half ? { from: f.day.value, to: f.day.value, half: true } : { from: f.from.value, to: f.to.value, half: false });
      const show = () => {
        range.hidden = half; one.hidden = !half;
        err.hidden = true;
        const x = cur();
        if (!x.from) { count.innerHTML = ''; return; }
        if (!half && x.to && x.to < x.from) { count.innerHTML = '<span class="red">The end date is before the start date.</span>'; return; }
        const n = leaveTotal(x);
        const sk = skippedText(x);
        const { days } = leaveDays(x);
        count.innerHTML = days.length
          ? `<b>${fmtN(n)}</b> ${n === 1 || n === 0.5 ? 'day' : 'days'}${sk ? ` · <span>${esc(sk)}</span>` : ''}`
          : `<span class="red">${esc(sk || 'No working day')} — nothing to count.</span>`;
      };
      form.querySelectorAll('[name="half"]').forEach(r => r.addEventListener('change', () => {
        half = r.value === '1' && r.checked ? true : r.value === '0' && r.checked ? false : half;
        if (half) f.day.value = f.from.value || f.day.value; else { f.from.value = f.day.value || f.from.value; if (!f.to.value || f.to.value < f.from.value) f.to.value = f.from.value; }
        show();
      }));
      f.from.addEventListener('change', () => { if (!f.to.value || f.to.value < f.from.value) f.to.value = f.from.value; show(); });
      f.to.addEventListener('change', show);
      f.day.addEventListener('change', show);
      show();
      const del = el.querySelector('[data-s="delete"]');
      if (del) del.addEventListener('click', () => {
        const snap = store.snapshot(l.id);
        store.remove(l.id);
        closeSheet();
        toast('Leave deleted', { actionLabel: 'Undo', action: () => store.restore(snap) });
      });
      form.addEventListener('submit', ev => {
        ev.preventDefault();
        const x = cur();
        const fail = msg => { err.textContent = msg; err.hidden = false; };
        if (!x.from) return fail('Pick the date.');
        if (!half && (!x.to || x.to < x.from)) return fail('The end date is before the start date.');
        if (diffDays(x.from, x.to) > 120) return fail('That is more than 4 months. Check the dates.');
        if (!leaveDays(x).days.length) return fail('Those days are all Sundays or holidays.');
        // a leave that overlaps another one
        const clash = store.list('leave').find(o => o.id !== (l && l.id) && o.from <= x.to && (o.half ? o.from : o.to || o.from) >= x.from);
        if (clash) return fail(`You already have leave on ${rangeText(clash)}.`);
        const fields = { from: x.from, to: x.to, half: x.half, note: f.note.value.trim() };
        const n = leaveTotal(fields);
        if (l) { store.update(l.id, fields); toast('Saved'); }
        else {
          const r = store.create('leave', fields);
          toast(`Leave added · ${fmtN(n)} ${n === 1 || n === 0.5 ? 'day' : 'days'}`, { actionLabel: 'Undo', action: () => store.remove(r.id) });
        }
        showDay(x.from);
        closeSheet();
      });
    }
  });
}

// ---------- events ----------
export function openEventSheet(id, defaults = {}) {
  const e = id ? store.get(id) : null;
  if (id && !e) return;
  // a function (wedding, reception) is an event with its own colour and a 9:30 AM reminder the day before
  const fn = e ? e.type === 'function' : defaults.type === 'function';
  const v = e ? { ...e } : { title: '', date: defaults.date || todayYmd(), time: '', end_time: '', place: '', color: 'green', remind: fn ? 'd1am' : 'none', notes: '' };
  const word = fn ? 'Function' : 'Event';
  const html = `
  <form class="tf" novalidate>
    <div class="sh-top" style="margin-bottom:0"><div><h2>${e ? word : 'New ' + word.toLowerCase()}</h2>${fn ? '<div class="sub">Wedding, reception or any family function</div>' : ''}</div><button type="button" class="ibtn" data-s="close" aria-label="Close">${icon('x')}</button></div>
    <label class="fl"><span>What</span><input class="inp" name="title" id="ef-title" value="${esc(v.title)}" placeholder="${fn ? 'e.g. Arun’s wedding, Reception' : 'e.g. Board meeting, Bank visit'}" autocomplete="off"></label>
    <label class="fl"><span>Date</span><input class="inp" type="date" name="date" value="${v.date || ''}"></label>
    <div class="grid2">
      <label class="fl"><span>From</span><input class="inp" type="time" name="time" value="${v.time || ''}"></label>
      <label class="fl"><span>Until</span><input class="inp" type="time" name="end_time" value="${v.end_time || ''}"></label>
    </div>
    <label class="fl"><span>${fn ? 'Venue' : 'Where'}</span><input class="inp" name="place" value="${esc(v.place || '')}" placeholder="${fn ? 'e.g. Lulu Convention Centre, Thrissur' : 'Optional'}" autocomplete="off"></label>
    ${fn ? '' : `<div class="fl"><span id="ef-cl">Colour</span><div class="swatches" role="radiogroup" aria-labelledby="ef-cl">${Object.entries(EVENT_COLORS).map(([k, [fg, bg]]) => `<label title="${k}"><input type="radio" name="color" value="${k}" ${(v.color || 'green') === k ? 'checked' : ''}><span style="background:${bg};border-color:${fg}"><i style="background:${fg}"></i></span><b class="vh">${k}</b></label>`).join('')}</div></div>`}
    <div class="fl"><span>Reminder</span>${pickerHTML({ name: 'remind', value: v.remind || 'none', options: EV_REMIND.map(([k, l]) => ({ value: k, label: l })), label: 'Reminder' })}</div>
    <label class="fl"><span>Notes</span><textarea class="inp" name="notes" rows="2" placeholder="${fn ? 'Gift, who is going with you…' : 'Agenda, people, papers to take…'}">${esc(v.notes || '')}</textarea></label>
    <p class="ferr" data-s="err" role="alert" hidden></p>
    <div class="sh-acts">
      ${e ? `<button type="button" class="btn danger" data-s="delete">${icon('trash')}Delete</button>` : ''}
      <span class="sp"></span>
      <button type="button" class="btn" data-s="close">Cancel</button>
      <button type="submit" class="btn primary">${e ? 'Save' : 'Add ' + word.toLowerCase()}</button>
    </div>
  </form>`;
  openSheet(html, {
    label: e ? word : 'New ' + word.toLowerCase(),
    focus: e ? null : '#ef-title',
    onMount(el) {
      const form = el.querySelector('form');
      const f = form.elements;
      const err = el.querySelector('[data-s="err"]');
      const del = el.querySelector('[data-s="delete"]');
      if (del) del.addEventListener('click', () => {
        const snap = store.snapshot(e.id);
        store.remove(e.id);
        closeSheet();
        toast(`${word} deleted`, { actionLabel: 'Undo', action: () => store.restore(snap) });
      });
      form.addEventListener('submit', ev => {
        ev.preventDefault();
        const showErr = (msg, field) => { err.textContent = msg; err.hidden = false; field && field.focus(); };
        const fields = {
          title: f.title.value.trim(), date: f.date.value || null, time: f.time.value || null, end_time: f.end_time.value || null,
          place: f.place.value.trim(), color: fn ? 'rose' : (form.querySelector('[name="color"]:checked') || {}).value || 'green',
          remind: f.remind.value, notes: f.notes.value.trim()
        };
        if (fn) fields.type = 'function';
        if (!fields.title) return showErr(`Please type what the ${word.toLowerCase()} is.`, f.title);
        if (!fields.date) return showErr('Pick a date.', f.date);
        if (fields.time && fields.end_time && fields.end_time < fields.time) return showErr('The end time is before the start time.', f.end_time);
        fields.remind_at = computeRemindAt({ due_date: fields.date, due_time: fields.time, remind: fields.remind });
        if (e) { store.update(e.id, fields); toast('Saved'); }
        else {
          const r = store.create('event', fields);
          toast(`${word} added · ${fmtDate(r.date)}${r.time ? ', ' + fmtTime(r.time) : ''}`, { actionLabel: 'Undo', action: () => store.remove(r.id) });
        }
        if (fields.remind_at) maybeAsk();
        showDay(fields.date);
        closeSheet();
      });
    }
  });
}

// ---------- holidays ----------
export function openHolidaySheet(id, defaults = {}, back = null) {
  const h = id ? store.get(id) : null;
  if (id && !h) return;
  const v = h ? { ...h } : { date: defaults.date || todayYmd(), name: '', note: '' };
  const html = `
  <form class="tf" novalidate>
    <div class="sh-top" style="margin-bottom:0"><h2>${h ? 'Holiday' : 'Add a holiday'}</h2><button type="button" class="ibtn" data-s="close" aria-label="Close">${icon('x')}</button></div>
    <label class="fl"><span>Date</span><input class="inp" type="date" name="date" value="${v.date || ''}"></label>
    <label class="fl"><span>Holiday</span><input class="inp" name="name" id="hf-name" value="${esc(v.name)}" placeholder="e.g. Onam, Pongal, Christmas" autocomplete="off"></label>
    <label class="fl"><span>Tag</span><input class="inp" name="note" value="${esc(v.note || '')}" placeholder="Optional: All, Kerala or Thrissur" autocomplete="off" list="hol-tags"></label>
    <datalist id="hol-tags"><option value="All"><option value="Kerala"><option value="Thrissur"></datalist>
    <p class="ferr" data-s="err" role="alert" hidden></p>
    <div class="sh-acts">
      ${h ? `<button type="button" class="btn danger" data-s="delete">${icon('trash')}Delete</button>` : ''}
      <span class="sp"></span>
      <button type="button" class="btn" data-s="${back ? 'back' : 'close'}">${back ? 'Back' : 'Cancel'}</button>
      <button type="submit" class="btn primary">${h ? 'Save' : 'Add holiday'}</button>
    </div>
  </form>`;
  openSheet(html, {
    label: h ? 'Holiday' : 'Add a holiday',
    focus: h ? null : '#hf-name',
    onMount(el) {
      const form = el.querySelector('form');
      const f = form.elements;
      const err = el.querySelector('[data-s="err"]');
      const done = () => (back ? back() : closeSheet());
      const b = el.querySelector('[data-s="back"]');
      if (b) b.addEventListener('click', () => back());
      const del = el.querySelector('[data-s="delete"]');
      if (del) del.addEventListener('click', () => {
        const snap = store.snapshot(h.id);
        store.remove(h.id);
        done();
        toast('Holiday deleted', { actionLabel: 'Undo', action: () => store.restore(snap) });
      });
      form.addEventListener('submit', ev => {
        ev.preventDefault();
        const fields = { date: f.date.value || null, name: f.name.value.trim(), note: f.note.value.trim() };
        if (!fields.date) { err.textContent = 'Pick the date.'; err.hidden = false; return; }
        if (!fields.name) { err.textContent = 'Type the name of the holiday.'; err.hidden = false; f.name.focus(); return; }
        if (h) { store.update(h.id, fields); toast('Saved'); }
        else { const r = store.create('holiday', fields); toast(`Holiday added · ${fmtDate(r.date)}`, { actionLabel: 'Undo', action: () => store.remove(r.id) }); }
        showDay(fields.date);
        done();
      });
    }
  });
}

export function openHolidayManager(year) {
  const y = year || +(st.month || todayYmd()).slice(0, 4);
  const list = holidaysBetween(`${y}-01-01`, `${y}-12-31`);
  const html = `
  <div class="sh-top"><div><h2>Holidays</h2><div class="sub">${list.length ? plural(list.length, 'holiday') : 'None yet'} in ${y}</div></div><button type="button" class="ibtn" data-s="close" aria-label="Close">${icon('x')}</button></div>
  <div class="yr-nav"><button type="button" class="ibtn" data-s="y" data-n="-1" aria-label="Previous year">${icon('left')}</button><b>${y}</b><button type="button" class="ibtn" data-s="y" data-n="1" aria-label="Next year">${icon('right')}</button></div>
  ${list.length ? `<div class="hol-list">${list.map(h => { const d = parseYmd(h.date); return `<button type="button" class="hol-r" data-s="edit" data-id="${h.id}"><span class="hl-d"><b>${d.getDate()}</b><small>${MON_S[d.getMonth()]}</small></span><span class="hl-t"><b>${esc(h.name)}</b><small>${DOW_L_S(d)}</small></span>${holTag(h.note)}${icon('pencil')}</button>`; }).join('')}</div>`
    : `<div class="empty" style="margin-top:4px"><b>No holidays for ${y}</b><span>Add them one by one, or paste the company list in one go.</span></div>`}
  <div class="sh-acts" style="margin-top:16px">
    <button type="button" class="btn" data-s="import">${icon('upload')}Import a list</button>
    <span class="sp"></span>
    <button type="button" class="btn primary" data-s="add">${icon('plus')}Add holiday</button>
  </div>`;
  openSheet(html, {
    label: 'Holidays',
    onMount(el) {
      const again = () => openHolidayManager(y);
      el.querySelectorAll('[data-s="y"]').forEach(b => b.addEventListener('click', () => openHolidayManager(y + +b.dataset.n)));
      el.querySelectorAll('[data-s="edit"]').forEach(b => b.addEventListener('click', () => openHolidaySheet(b.dataset.id, {}, again)));
      el.querySelector('[data-s="add"]').addEventListener('click', () => openHolidaySheet(null, { date: `${y}-01-01` > todayYmd() ? `${y}-01-01` : todayYmd() }, again));
      el.querySelector('[data-s="import"]').addEventListener('click', () => openImportSheet(again, y));
    }
  });
}
const DOW_L_S = d => ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'][d.getDay()];
// the holiday's note as a coloured pill: ALL grey, KERALA green, THRISSUR amber, anything else plain
const holTag = note => (note ? `<span class="htag ${tagClass(note)}">${esc(String(note).toUpperCase())}</span>` : '');

// Reads lines like "26 Jan 2027, Republic Day", "26/01/2027 Republic Day",
// "2027-01-26<TAB>Republic Day" or "Republic Day - January 26, 2027".
// A month column is skipped, and a last column of ALL, Kerala, TCR or Thrissur becomes the note.
const MONS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const MRE = '(jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\\.?';
const TAGS = { all: 'All', kerala: 'Kerala', tcr: 'Thrissur', thrissur: 'Thrissur' };
const MON_WORD = /^(january|february|march|april|may|june|july|august|september|october|november|december|jan|feb|mar|apr|jun|jul|aug|sep|sept|oct|nov|dec)\.?$/i;
function mk(y, m, d) {
  y = +y; m = +m; d = +d;
  if (y < 100) y += 2000;
  if (!(m >= 1 && m <= 12 && d >= 1 && d <= 31 && y >= 2000 && y <= 2100)) return null;
  const dt = new Date(y, m - 1, d);
  return dt.getMonth() === m - 1 ? ymd(dt) : null;
}
export function parseHolidayLines(text, defaultYear = new Date().getFullYear()) {
  const ok = [], bad = [];
  for (const raw of String(text || '').split(/\r?\n/)) {
    const line = raw.replace(/ /g, ' ').trim();
    if (!line) continue;
    if (/^(s\.?\s*no|sl\.?\s*no|date|day|holiday|occasion|name)\b/i.test(line) && !/\d/.test(line.replace(/^(s\.?\s*no|sl\.?\s*no)/i, ''))) continue;
    let m, date = null, rest = line;
    const cut = mm => { rest = line.slice(0, mm.index) + ' ' + line.slice(mm.index + mm[0].length); };
    if ((m = line.match(/(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/))) { date = mk(m[1], m[2], m[3]); cut(m); }
    else if ((m = line.match(/(?:^|[^\d])(\d{1,2})[-/.](\d{1,2})[-/.](\d{4}|\d{2})(?!\d)/))) { date = mk(m[3], m[2], m[1]); cut(m); }
    else if ((m = line.match(new RegExp(`(\\d{1,2})(?:st|nd|rd|th)?[\\s\\-/.]*${MRE}(?:[\\s\\-/.,]*(\\d{4}|\\d{2}(?![\\d:])))?`, 'i')))) { date = mk(m[3] || defaultYear, MONS.indexOf(m[2].slice(0, 3).toLowerCase()) + 1, m[1]); cut(m); }
    else if ((m = line.match(new RegExp(`${MRE}\\s+(\\d{1,2})(?:st|nd|rd|th)?(?:,?\\s*(\\d{4}))?`, 'i')))) { date = mk(m[3] || defaultYear, MONS.indexOf(m[1].slice(0, 3).toLowerCase()) + 1, m[2]); cut(m); }
    // split what is left into columns; drop columns that are only a weekday, a month, a serial
    // number or a dash (a weekday inside a name, as in "Good Friday", stays)
    let cols = rest
      .replace(/\((?:mon|tue|wed|thu|fri|sat|sun)[a-z]*\.?\)/gi, ' ')
      .split(/[\t;|]+|,|\s{2,}/)
      .map(s => s.replace(/"/g, ' ').trim())
      .filter(s => s && !/^(mon|tue|wed|thu|fri|sat|sun)[a-z]*\.?$/i.test(s) && !MON_WORD.test(s) && !/^\d{1,3}[.)]?$/.test(s) && !/^[\-–—.:]+$/.test(s));
    let note = '';
    if (cols.length > 1 && TAGS[cols[cols.length - 1].toLowerCase()]) note = TAGS[cols.pop().toLowerCase()];
    // one column only (single spaces): a leading month word that is the date's month, and a last word that is a tag
    if (cols.length === 1 && date) {
      let s = cols[0];
      const mw = s.match(/^([a-z]+)\.?\s+(.+)$/i);
      // ("May Day" keeps its name; "May May Day" loses the month)
      if (mw && MON_WORD.test(mw[1]) && MONS.indexOf(mw[1].slice(0, 3).toLowerCase()) + 1 === +date.slice(5, 7) && !(/^may$/i.test(mw[1]) && !/^may\b/i.test(mw[2]))) s = mw[2];
      const tw = !note && s.match(/^(.+?)\s+([a-z]+)$/i);
      if (tw && TAGS[tw[2].toLowerCase()]) { note = TAGS[tw[2].toLowerCase()]; s = tw[1]; }
      cols = [s];
    }
    const name = cols
      .join(' ')
      .replace(/^\s*\d{1,3}\s*[.):]\s*/, '')
      .replace(/\s+/g, ' ')
      .replace(/^[\s,:\-–—.]+|[\s,:\-–—.]+$/g, '')
      .replace(/^\((?=[^)]*$)|^\(\s*\)|(?<=^[^(]*)\)$/g, '')
      .replace(/^\(([^()]*)\)$/, '$1')
      .trim();
    if (date && name) ok.push({ date, name, note });
    else bad.push(line);
  }
  return { ok, bad };
}

export function openImportSheet(back = null, year = null) {
  const y = year || +(st.month || todayYmd()).slice(0, 4);
  const html = `
  <div class="sh-top" style="margin-bottom:8px"><div><h2>Import holidays</h2><div class="sub">Paste the list, one holiday per line, or choose a file</div></div><button type="button" class="ibtn" data-s="close" aria-label="Close">${icon('x')}</button></div>
  <div class="tf">
    <label class="fl"><span>Holiday list</span><textarea class="inp mono" id="im-text" rows="7" placeholder="26 Jan 2027, Republic Day&#10;14/01/2027  Pongal&#10;2027-08-26  Onam (Thiruvonam)"></textarea></label>
    <div class="acts-l" style="margin-top:-4px">
      <label class="btn sm">${icon('upload')}Choose a file<input type="file" class="vh" id="im-file" accept=".csv,.txt,.tsv,.xlsx,.xls,text/plain,text/csv"></label>
      <span class="hint" style="margin:0">Excel, CSV or text. Dates without a year use ${y}. A month column is skipped; a last column of ALL, Kerala or TCR becomes the tag.</span>
    </div>
    <div class="im-prev" id="im-prev" aria-live="polite"></div>
    <div class="sh-acts">
      <span class="sp"></span>
      <button type="button" class="btn" data-s="${back ? 'back' : 'close'}">${back ? 'Back' : 'Cancel'}</button>
      <button type="button" class="btn primary" data-s="go" disabled>Import</button>
    </div>
  </div>`;
  openSheet(html, {
    label: 'Import holidays',
    focus: '#im-text',
    onMount(el) {
      const ta = el.querySelector('#im-text');
      const prev = el.querySelector('#im-prev');
      const go = el.querySelector('[data-s="go"]');
      const b = el.querySelector('[data-s="back"]');
      if (b) b.addEventListener('click', () => back());
      let parsed = { ok: [], bad: [] };
      const existing = new Set(store.list('holiday').map(h => `${h.date}|${h.name.toLowerCase()}`));
      const check = () => {
        parsed = parseHolidayLines(ta.value, y);
        const fresh = parsed.ok.filter(h => !existing.has(`${h.date}|${h.name.toLowerCase()}`));
        const dup = parsed.ok.length - fresh.length;
        parsed.fresh = fresh;
        if (!ta.value.trim()) { prev.innerHTML = ''; go.disabled = true; go.textContent = 'Import'; return; }
        prev.innerHTML = `<p class="im-sum"><b>${plural(fresh.length, 'holiday')} to add</b>${dup ? ` · ${dup} already there` : ''}${parsed.bad.length ? ` · <span class="red">${plural(parsed.bad.length, 'line')} not understood</span>` : ''}</p>
          ${fresh.length ? `<div class="im-list">${fresh.slice(0, 60).map(h => `<div><span>${esc(fmtDate(h.date))}</span><b>${esc(h.name)}</b>${holTag(h.note)}</div>`).join('')}${fresh.length > 60 ? `<div><span></span><b>and ${fresh.length - 60} more</b></div>` : ''}</div>` : ''}
          ${parsed.bad.length ? `<div class="im-bad"><b>Not understood (check the date):</b>${parsed.bad.slice(0, 8).map(l => `<span>${esc(l)}</span>`).join('')}</div>` : ''}`;
        go.disabled = !fresh.length;
        go.textContent = fresh.length ? `Import ${plural(fresh.length, 'holiday')}` : 'Import';
      };
      let t = null;
      ta.addEventListener('input', () => { clearTimeout(t); t = setTimeout(check, 150); });
      el.querySelector('#im-file').addEventListener('change', async ev => {
        const file = ev.target.files && ev.target.files[0];
        ev.target.value = '';
        if (!file) return;
        try {
          ta.value = /\.xlsx?$/i.test(file.name) ? await excelToText(file) : await file.text();
          check();
        } catch (e) { toast(e.message || 'That file could not be read', { duration: 6000 }); }
      });
      go.addEventListener('click', () => {
        const list = parsed.fresh || [];
        if (!list.length) return;
        const ids = list.map(h => store.create('holiday', { date: h.date, name: h.name, note: h.note || '' }, { silent: true }).id);
        store.update(ids[ids.length - 1], {});
        const first = list.map(h => h.date).sort()[0];
        showDay(first);
        if (back) back(); else closeSheet();
        toast(`${plural(list.length, 'holiday')} imported`, { actionLabel: 'Undo', action: () => ids.forEach(id => store.remove(id)) });
      });
    }
  });
}
