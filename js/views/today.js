// Today: greeting, quick add, what's next, the week, the day's list, and what's coming up.
import * as store from '../store.js';
import { CONFIG } from '../config.js';
import { esc, icon, toast } from '../ui.js';
import { todayYmd, addDays, startOfWeek, parseYmd, DOW_S, DOW_L, MON_S, relDay, fmtTime, fmtDate, greeting, diffDays, hmOf, parseQuick, plural } from '../dates.js';
import { byTime, isOverdue, computeRemindAt, whenLabel, PRIO, sourceOf } from '../tasks.js';
import { taskRow, pointsRow, compRow, empty } from '../components.js';
import { duesBetween, lateDues } from '../compliance.js';
import { expiriesBetween } from '../documents.js';
import { moveToToday } from '../actions.js';
import { openTaskSheet } from '../sheets.js';
import { maybeAsk } from '../reminders.js';
import { pointDays, namesLabel, openPoints } from '../pointsdata.js';
import { me } from '../cats.js';
import { openWork, isLate } from './team.js';
import { renewalsBetween } from './facilities.js';
import { openEventSheet, showDay } from './calendar.js';
import { eventsBetween } from '../gcal.js';
import { googleRow } from './gcal.js';

const st = { sel: null, qa: '' };

function describe(text, sel) {
  if (!text.trim()) return '';
  const p = parseQuick(text, sel);
  const parts = [relDay(p.date || sel)];
  if (p.time) parts.push(fmtTime(p.time));
  if (p.priority) parts.push(`${PRIO[p.priority]} priority`);
  if (p.time) parts.push('reminder on');
  return `Adds “${p.title}” · ${parts.join(' · ')}`;
}

const shortDay = d => { const x = parseYmd(d); return `${DOW_S[x.getDay()]} ${x.getDate()}`.toUpperCase(); };
const timedFirst = (a, b) => (a.due_time ? 0 : 1) - (b.due_time ? 0 : 1) || byTime(a, b);
const pointsHref = d => (d.people.length ? `#/points/${d.people[0]}` : '#/points');

export function render(ctx) {
  const today = ctx.today;
  if (!st.sel) st.sel = today;
  const sel = st.sel;
  const all = store.list('task');
  const todays = all.filter(t => t.due_date === today);
  const openToday = todays.filter(t => !t.done);
  const overdue = all.filter(t => isOverdue(t, today)).sort((a, b) => a.due_date.localeCompare(b.due_date) || byTime(a, b));
  const pdays = pointDays();
  const pByDate = new Map(pdays.map(d => [d.date, d]));
  const pLate = pdays.filter(d => d.date < today);
  const pToday = pByDate.get(today);
  const hols = new Map(store.list('holiday').map(h => [h.date, h.name]));
  // compliance due dates: late ones, and the open ones by day
  const cLate = lateDues(today);
  const ws0 = startOfWeek(sel);
  const cWeek = duesBetween(ws0 < today ? ws0 : today, addDays(ws0, 6) > addDays(today, 14) ? addDays(ws0, 6) : addDays(today, 14));
  const cOpenOn = d => cWeek.filter(x => x.date === d && !x.done);
  const cToday = cOpenOn(today);

  const gToday = eventsBetween(today, today);

  // ---- greeting ----
  const todoCount = openToday.length + (pToday ? 1 : 0) + cToday.length;
  const lateCount = overdue.length + pLate.length + cLate.length;
  let sub = `${shortDay(today)} ${MON_S[parseYmd(today).getMonth()].toUpperCase()}`;
  if (hols.has(today)) sub += ` · ${esc(hols.get(today).toUpperCase())}`;
  sub += ` · ${todoCount ? `${todoCount} TO DO` : (todays.length ? 'ALL DONE' : gToday.length ? 'NO TO-DOS' : 'NOTHING PLANNED')}`;
  if (gToday.length) sub += ` · ${gToday.length} IN GOOGLE CALENDAR`;
  if (lateCount) sub += ` · <span class="red">${lateCount} OVERDUE</span>`;

  // ---- next up: the next timed thing today, else the first high one, else the first open one ----
  const nowHM = hmOf(new Date());
  const openSorted = openToday.slice().sort(timedFirst);
  const next = openSorted.find(t => t.due_time && t.due_time >= nowHM) || openSorted.find(t => t.priority === 'high') || openSorted.find(t => !t.due_time) || null;
  let nextCard = '';
  if (sel === today && next) {
    const bits = [];
    if (next.priority === 'high') bits.push('High');
    if (sourceOf(next) === 'team') bits.push('Team');
    if (next.category && sourceOf(next) !== 'team') bits.push(next.category);
    const [hm, ap] = next.due_time ? fmtTime(next.due_time).split(' ') : ['', ''];
    nextCard = `<section class="next" aria-label="Next up">
      <div class="tx"><div class="k">NEXT UP${next.due_time ? ` · ${esc(fmtTime(next.due_time))}` : ''}</div>
        <button type="button" class="t" data-act="edit" data-id="${next.id}">${esc(next.title)}</button>
        ${bits.length ? `<div class="m">${esc(bits.join(' · '))}</div>` : ''}</div>
      ${hm ? `<span class="big" aria-hidden="true">${hm}<small style="font-size:16px;margin-left:4px">${ap}</small></span>` : ''}
      <div class="nacts"><button type="button" class="nbtn solid" data-act="toggle" data-id="${next.id}">DONE</button><button type="button" class="nbtn" data-act="snooze" data-id="${next.id}">LATER</button></div>
      <button type="button" class="nchk" data-act="toggle" data-id="${next.id}" aria-label="Mark done: ${esc(next.title)}">${icon('check')}</button>
    </section>`;
  } else if (sel === today && !openToday.length && !lateCount && !cToday.length && !gToday.length) {
    nextCard = `<section class="next calm" aria-label="Next up"><div class="tx"><div class="k">NEXT UP</div><span class="t">${todays.length ? 'All done for today' : 'Nothing planned'}</span><div class="m">Type in the box above to add something</div></div></section>`;
  }

  // ---- the week ----
  const ws = startOfWeek(sel);
  const days = [...Array(7)].map((_, i) => addDays(ws, i));
  const gWeek = eventsBetween(ws, addDays(ws, 6));
  const week = days.map(d => {
    const ts = all.filter(t => t.due_date === d && !t.done).sort(timedFirst);
    const pd = pByDate.get(d);
    const cs = cOpenOn(d);
    const gs = gWeek.filter(g => g.date === d);
    const dots = [];
    if (ts.some(t => t.priority === 'high')) dots.push('h');
    if (ts.some(t => sourceOf(t) === 'team')) dots.push('b');
    if (pd) dots.push('p');
    if (cs.length) dots.push('c');
    if (gs.length) dots.push('m');
    if (ts.some(t => t.priority !== 'high' && sourceOf(t) !== 'team')) dots.push('t');
    const dd = parseYmd(d);
    const we = dd.getDay() === 0 || dd.getDay() === 6;
    const hol = hols.get(d);
    const first = hol || (ts[0] ? ts[0].title : (pd ? `PFD · ${namesLabel(pd.people)}` : (cs[0] ? cs[0].rule.name : (gs[0] ? gs[0].title : ''))));
    const n = ts.length + (pd ? 1 : 0) + cs.length;
    const more = n + gs.length - (hol ? 0 : 1);
    const label = first ? `${first}${more > 0 ? ` +${more}` : ''}` : '';
    return `<button type="button" class="day${d === today ? ' today' : ''}${we ? ' we' : ''}${hol ? ' hol' : ''}" data-act="day" data-d="${d}" aria-pressed="${d === sel}" aria-label="${fmtDate(d)}${d === today ? ', today' : ''}${hol ? `, ${esc(hol)}` : ''}: ${n ? plural(n, 'thing') + ' to do' : 'nothing open'}${gs.length ? `, ${gs.length} in Google Calendar` : ''}"><span class="dw">${DOW_S[dd.getDay()]}</span><span class="dn">${dd.getDate()}</span><span class="dots">${dots.map(c => `<i class="${c}"></i>`).join('')}</span><span class="dl">${esc(label)}</span></button>`;
  }).join('');

  // ---- the selected day's list, with a "now" line today ----
  const dayTasks = all.filter(t => t.due_date === sel).sort(timedFirst);
  const pd = pByDate.get(sel);
  const items = dayTasks.map(t => ({ hm: t.due_time || '99:99', html: taskRow(t, { mode: 'plan', today }) }));
  if (pd) items.push({ hm: pd.remind ? '10:00' : '99:99', html: pointsRow(pd, { names: namesLabel(pd.people), href: pointsHref(pd) }) });
  const cDay = duesBetween(sel, sel);
  for (const c of cDay) items.push({ hm: '99:99', html: compRow(c) });
  for (const g of gWeek) if (g.date === sel) items.push({ hm: g.time || '00:00', html: googleRow(g) });
  items.sort((a, b) => a.hm.localeCompare(b.hm));
  const rows = [];
  let nowPlaced = sel !== today || !items.some(i => i.hm !== '99:99' && i.hm !== '00:00');
  for (const i of items) {
    if (!nowPlaced && i.hm > nowHM) { rows.push(`<div class="now" aria-hidden="true"><i></i><b>NOW · ${esc(fmtTime(nowHM))}</b><span></span></div>`); nowPlaced = true; }
    rows.push(i.html);
  }
  const n = diffDays(today, sel);
  const planTitle = n === 0 ? 'To do today' : n === 1 ? 'Tomorrow' : n === -1 ? 'Yesterday' : (n > 1 && n < 7 ? DOW_L[parseYmd(sel).getDay()] : fmtDate(sel));
  const dTotal = dayTasks.length + cDay.length, dDone = dayTasks.filter(t => t.done).length + cDay.filter(c => c.done).length;
  const planBody = rows.length ? `<div class="box">${rows.join('')}</div>` : `<div style="margin-top:10px">${sel === today
    ? empty('Nothing planned for today', 'Type in the box above to add a task.')
    : empty('Nothing planned', 'Add something for this day.', `<button type="button" class="btn sm" data-act="newForDay">${icon('plus')}Add a task</button>`)}</div>`;

  const overdueBlock = (sel === today && lateCount) ? `
    <section aria-labelledby="od-h">
      <div class="sh red"><h2 id="od-h">Overdue · ${lateCount}</h2>${overdue.length ? '<button type="button" class="btn ghost sm" data-act="moveAll">Move all to today</button>' : ''}</div>
      <div class="box">${cLate.map(c => compRow(c, { mode: 'date', late: true })).join('')}${overdue.map(t => taskRow(t, { mode: 'date', today })).join('')}${pLate.map(d => pointsRow(d, { names: namesLabel(d.people), href: pointsHref(d), mode: 'date', late: true })).join('')}</div>
    </section>` : '';

  // ---- side: numbers and coming up ----
  const work = openWork();
  const workLate = work.filter(w => isLate(w, today)).length;
  const ptsOpen = openPoints().length;
  const ren = renewalsBetween(today, addDays(today, 120))[0];
  const two = v => String(v).padStart(2, '0');
  const tiles = `<div class="tiles">
      <a class="tile-n${lateCount ? ' red' : ''}" href="#/tasks"><b>${two(lateCount)}</b><span>Overdue</span></a>
      <a class="tile-n blu" href="#/team"><b>${two(work.length)}</b><span>Team work open${workLate ? ` · <span class="red">${workLate} late</span>` : ''}</span></a>
      <a class="tile-n pur" href="#/points"><b>${two(ptsOpen)}</b><span>PFD to discuss</span></a>
      ${ren ? `<a class="tile-n or" href="#/facilities"><b>${two(Math.max(0, diffDays(today, ren.date)))}</b><span>Days · ${esc(ren.title)}</span></a>`
        : `<a class="tile-n grn" href="#/tasks"><b>${two(todays.filter(t => t.done).length)}</b><span>Done today</span></a>`}
    </div>`;

  const until = addDays(today, 14);
  const cu = [];
  for (const t of all) if (!t.done && t.due_date && t.due_date > today && t.due_date <= until) cu.push({ d: t.due_date, hm: t.due_time || '99:99', html: `<button type="button" class="cu" data-act="edit" data-id="${t.id}"><i class="${t.priority === 'high' ? 'h' : sourceOf(t) === 'team' ? 'b' : t.link && t.link.kind === 'claim' ? 't' : t.link && t.link.kind === 'point' ? 'p' : ''}"></i><span class="t">${esc(t.title)}</span>${t.priority === 'high' ? '<span class="hi">HIGH</span>' : ''}</button>` });
  for (const d of pdays) if (d.date > today && d.date <= until) cu.push({ d: d.date, hm: '10:00', html: `<a class="cu" href="${pointsHref(d)}"><i class="p"></i><span class="t">PFD with ${esc(namesLabel(d.people))} · ${d.count}</span>${d.high ? '<span class="hi">HIGH</span>' : ''}</a>` });
  // events and functions you added (not the hidden reminder ones), and holidays
  for (const e of store.list('event')) if (!e.auto && e.date > today && e.date <= until) cu.push({ d: e.date, hm: e.time || '00:00', html: `<button type="button" class="cu" data-act="openEvent" data-id="${e.id}"><i class="${e.type === 'function' ? 'f' : 'g'}"></i><span class="t">${esc(e.title)}</span>${e.time ? `<span class="cu-r">${esc(fmtTime(e.time))}</span>` : ''}</button>` });
  for (const g of eventsBetween(addDays(today, 1), until)) if (g.first) cu.push({ d: g.date, hm: g.time || '00:00', html: `<button type="button" class="cu" data-act="openG" data-id="${esc(g.id)}"><i class="m"></i><span class="t">${esc(g.title)}</span>${g.time ? `<span class="cu-r">${esc(fmtTime(g.time))}</span>` : ''}</button>` });
  for (const h of store.list('holiday')) if (h.date > today && h.date <= until) cu.push({ d: h.date, hm: '00:00', html: `<a class="cu" href="#/calendar" data-act="goCal" data-d="${h.date}"><i class="r"></i><span class="t">${esc(h.name)}</span><span class="cu-r">HOLIDAY</span></a>` });
  for (const c of cWeek) if (!c.done && c.date > today && c.date <= until) cu.push({ d: c.date, hm: '10:00', html: `<button type="button" class="cu" data-act="openComp" data-due="${c.date}"><i class="c"></i><span class="t">${esc(c.rule.name)} due</span></button>` });
  for (const x of expiriesBetween(addDays(today, 1), until)) cu.push({ d: x.date, hm: '10:01', html: `<button type="button" class="cu" data-act="openDocRec" data-id="${x.rec.id}"><i class="a"></i><span class="t">${esc(x.title)}</span></button>` });
  cu.sort((a, b) => a.d.localeCompare(b.d) || a.hm.localeCompare(b.hm));
  let cuHtml = '', lastD = '', shown = 0;
  for (const c of cu) {
    if (shown >= 9) break;
    if (c.d !== lastD) { cuHtml += `<div class="cu-day">${esc(relDay(c.d) === 'Tomorrow' ? 'Tomorrow' : shortDay(c.d))}</div>`; lastD = c.d; }
    cuHtml += c.html; shown++;
  }

  return `
  <section class="hello" aria-label="Home">
    <div class="hello-row">
      <div>
        <div class="g">${esc(greeting().toUpperCase())},</div>
        <h1>${esc(me().name)}<i>.</i></h1>
        <div class="sub">${sub}</div>
      </div>
      <div class="qa-wrap">
        <form class="qa" data-form="qa" autocomplete="off">
          <label for="qa-in" class="vh">Quick add a task</label>
          <input id="qa-in" name="qa" value="${esc(st.qa)}" placeholder="Add a task" enterkeyhint="done" autocomplete="off">
          <button class="qa-go" type="submit" aria-label="Add task">${icon('plus')}</button>
        </form>
        <div class="qa-hint" id="qa-hint" aria-live="polite">${esc(describe(st.qa, sel))}</div>
      </div>
    </div>
  </section>
  <div class="page">
    <div class="cols">
      <div class="stack">
        ${nextCard}
        <section aria-labelledby="wk-h">
          <div class="wk-head">
            <h2 class="big-h" id="wk-h">${sel >= ws && today >= ws && today <= addDays(ws, 6) ? 'This week' : `Week of ${esc(fmtDate(ws))}`}</h2>
            <span class="wk-nav">
              ${sel !== today ? '<button type="button" class="btn sm" data-act="goToday">Today</button>' : ''}
              <button type="button" class="ibtn" data-act="week" data-n="-7" aria-label="Previous week">${icon('left')}</button>
              <button type="button" class="ibtn" data-act="week" data-n="7" aria-label="Next week">${icon('right')}</button>
            </span>
          </div>
          <div class="week">${week}</div>
        </section>
        <section aria-labelledby="plan-h">
          <div class="sh"><h2 id="plan-h">${esc(planTitle)}${dTotal ? ` · ${dTotal + (pd ? 1 : 0)}` : ''}</h2><span class="aside">${dTotal ? `${dDone} of ${dTotal} done` : ''}</span></div>
          ${planBody}
          ${dTotal ? `<div class="hint hide-desk">${icon('arrowR')}<span>Swipe right to finish</span><span class="sep">·</span>${icon('arrowL')}<span>left to remind later</span></div>` : ''}
        </section>
        ${overdueBlock}
      </div>
      <aside class="stack" aria-label="At a glance">
        <div class="hide-phone">${tiles}</div>
        <section class="side-card" aria-labelledby="cu-h">
          <div class="sh" style="align-items:center"><h2 class="big-h" id="cu-h">Coming up</h2><a href="#/tasks" data-act="seeUpcoming" class="btn ghost sm">See all</a></div>
          ${cuHtml ? `<div class="cu-list">${cuHtml}</div>` : '<p class="hint">Nothing in the next two weeks.</p>'}
        </section>
      </aside>
    </div>
  </div>`;
}

export const actions = {
  day(el) { st.sel = el.dataset.d; return true; },
  week(el) { st.sel = addDays(st.sel || todayYmd(), +el.dataset.n); return true; },
  goToday() { st.sel = todayYmd(); return true; },
  moveAll() { moveToToday(store.list('task').filter(t => isOverdue(t)).map(t => t.id)); },
  newForDay() { openTaskSheet(null, { due_date: st.sel }); },
  seeUpcoming() { sessionStorage.setItem('stardesk.seg', 'upcoming'); },
  openEvent(el) { openEventSheet(el.dataset.id); },
  goCal(el) { showDay(el.dataset.d); }
};

export function onInput(e) {
  if (e.target.id !== 'qa-in') return;
  st.qa = e.target.value;
  const h = document.getElementById('qa-hint');
  if (h) h.textContent = describe(st.qa, st.sel || todayYmd());
}

export function onSubmit(e) {
  if (e.target.dataset.form !== 'qa') return;
  const text = st.qa.trim();
  if (!text) { document.getElementById('qa-in')?.focus(); return; }
  const sel = st.sel || todayYmd();
  const p = parseQuick(text, sel);
  const fields = { title: p.title, notes: '', due_date: p.date || sel, due_time: p.time, priority: p.priority, category: '', repeat: 'none', remind: p.time ? 'at' : 'none', done: false };
  fields.remind_at = computeRemindAt(fields);
  st.qa = '';
  const r = store.create('task', fields);
  if (fields.remind_at) maybeAsk();
  toast(`Added · ${whenLabel(r)}`, { actionLabel: 'Undo', action: () => store.remove(r.id) });
}

export function selectedDay() { return st.sel || todayYmd(); }
