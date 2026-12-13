// Today: greeting, quick add, week strip, the day's plan, overdue and coming up.
import * as store from '../store.js';
import { CONFIG } from '../config.js';
import { esc, icon, STAR, BGSTAR, toast } from '../ui.js';
import { todayYmd, addDays, startOfWeek, parseYmd, DOW_S, DOW_L, MON_L, MON_S, longDate, relDay, fmtTime, fmtDate, fmtWhen, greeting, diffDays, hmOf, parseQuick, plural } from '../dates.js';
import { byTime, byDateTime, isOverdue, computeRemindAt, whenLabel, PRIO } from '../tasks.js';
import { taskRow, syncInfo, empty } from '../components.js';
import { moveToToday } from '../actions.js';
import { openTaskSheet } from '../sheets.js';
import { maybeAsk } from '../reminders.js';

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

function monthLabel(days) {
  const a = parseYmd(days[0]), b = parseYmd(days[6]);
  if (a.getMonth() === b.getMonth()) return `${MON_L[a.getMonth()]} ${a.getFullYear()}`;
  return `${MON_S[a.getMonth()]} – ${MON_S[b.getMonth()]} ${b.getFullYear()}`;
}

export function render(ctx) {
  const today = ctx.today;
  if (!st.sel) st.sel = today;
  const sel = st.sel;
  const all = store.list('task');
  const todays = all.filter(t => t.due_date === today);
  const openToday = todays.filter(t => !t.done).length;
  const doneToday = todays.filter(t => t.done).length;
  const overdue = all.filter(t => isOverdue(t, today)).sort(byDateTime);
  const sync = syncInfo(ctx.sync);

  const hols = new Map(store.list('holiday').map(h => [h.date, h.name]));
  let sub = `${longDate(today)} · `;
  if (hols.has(today)) sub += `${hols.get(today)} (holiday) · `;
  sub += openToday ? `${plural(openToday, 'task')} left today` : (todays.length ? 'all done for today' : 'nothing planned today');
  if (overdue.length) sub += ` · ${overdue.length} overdue`;

  // week strip
  const ws = startOfWeek(sel);
  const days = [...Array(7)].map((_, i) => addDays(ws, i));
  const week = days.map(d => {
    const ts = all.filter(t => t.due_date === d);
    const o = ts.filter(t => !t.done).length;
    const dots = o ? '<i></i>'.repeat(Math.min(3, o)) : (ts.length ? '<i class="g"></i>' : '');
    const dd = parseYmd(d);
    const we = dd.getDay() === 0 || dd.getDay() === 6;
    const hol = hols.get(d);
    return `<button type="button" class="day${d === today ? ' today' : ''}${we ? ' we' : ''}${hol ? ' hol' : ''}" data-act="day" data-d="${d}" aria-pressed="${d === sel}" ${hol ? `title="${esc(hol)}"` : ''} aria-label="${longDate(d)}${d === today ? ', today' : ''}${hol ? `, ${esc(hol)}` : ''}: ${o ? plural(o, 'open task') : 'nothing open'}"><span class="dw">${DOW_S[dd.getDay()]}</span><span class="dn">${dd.getDate()}</span><span class="dots">${dots}</span></button>`;
  }).join('');

  // the selected day's plan, with a "now" line today
  const dayTasks = all.filter(t => t.due_date === sel).sort(byTime);
  const nowHM = hmOf(new Date());
  const rows = [];
  let nowPlaced = sel !== today;
  const nowLine = () => `<div class="now" aria-hidden="true"><b>${fmtTime(nowHM).replace(/ (AM|PM)$/, '')}</b><i></i><span></span><em>NOW</em></div>`;
  for (const t of dayTasks) {
    if (!nowPlaced && t.due_time && t.due_time > nowHM) { rows.push(nowLine()); nowPlaced = true; }
    rows.push(taskRow(t, { mode: 'plan', today }));
  }
  if (!nowPlaced && dayTasks.some(t => t.due_time)) rows.push(nowLine());

  const n = diffDays(today, sel);
  const planTitle = n === 0 ? 'Today’s plan' : n === 1 ? 'Tomorrow’s plan' : n === -1 ? 'Yesterday' : (n > 1 && n < 7 ? `${DOW_L[parseYmd(sel).getDay()]}’s plan` : `Plan for ${fmtDate(sel)}`);
  const dTotal = dayTasks.length, dDone = dayTasks.filter(t => t.done).length;
  const planAside = dTotal ? `${dDone} of ${dTotal} done` : '';
  const planBody = rows.length ? rows.join('') : (sel === today
    ? empty('Nothing planned for today', 'Type in the box above, e.g. “Call SBI tomorrow 3pm”.')
    : empty('Nothing planned', 'Add something for this day.', `<button type="button" class="btn sm" data-act="newForDay">${icon('plus')}Add a task</button>`));

  const overdueBlock = (sel === today && overdue.length) ? `
    <section aria-labelledby="od-h">
      <div class="sh red"><h2 id="od-h">Overdue</h2><button type="button" class="btn ghost sm" data-act="moveAll">Move all to today</button></div>
      <div class="list">${overdue.map(t => taskRow(t, { mode: 'date', today })).join('')}</div>
    </section>` : '';

  // coming up: the next two weeks
  const upcoming = all.filter(t => !t.done && t.due_date && t.due_date > today && t.due_date <= addDays(today, 14)).sort(byDateTime).slice(0, 8);
  const cu = upcoming.length
    ? `<div class="cu-list">${upcoming.map(t => `<button type="button" class="cu" data-act="edit" data-id="${t.id}"><span class="when">${esc(relDay(t.due_date))}</span><span class="tx"><span class="t" style="display:block">${esc(t.title)}</span><span class="m" style="display:block">${esc(t.due_time ? fmtTime(t.due_time) : (t.category || 'Any time'))}</span></span></button>`).join('')}</div>`
    : `<p class="hint" style="margin-top:10px">Nothing in the next two weeks.</p>`;

  // laptop side card: today's progress and the next reminder
  const pct = todays.length ? Math.round(doneToday / todays.length * 100) : 0;
  const nextRem = all.filter(t => !t.done && t.remind_at && Date.parse(t.remind_at) > Date.now()).sort((a, b) => a.remind_at.localeCompare(b.remind_at))[0];

  return `
  <header class="hero">${BGSTAR}
    <div class="hero-top">
      <div class="hero-brand">${STAR}<span>Star Desk</span></div>
      <div class="hero-acts">
        <a class="hbtn" href="#/more" aria-label="${esc(sync.label)}" title="${esc(sync.label)}">${icon(sync.icon)}</a>
        <a class="hav" href="#/more" aria-label="Settings">${esc(CONFIG.userName.charAt(0))}</a>
      </div>
    </div>
    <h1>${greeting()}, ${esc(CONFIG.userName)}</h1>
    <div class="sub">${esc(sub)}</div>
  </header>
  <form class="qa" data-form="qa" autocomplete="off">
    <label for="qa-in" class="vh">Quick add a task</label>
    <input id="qa-in" name="qa" value="${esc(st.qa)}" placeholder="Add a task, e.g. “Call SBI 3pm”" enterkeyhint="done" autocomplete="off">
    <button class="qa-go" type="submit" aria-label="Add task">${icon('plus')}</button>
  </form>
  <div class="qa-hint" id="qa-hint" aria-live="polite">${esc(describe(st.qa, sel))}</div>
  <div class="page">
    <div class="cols">
      <div class="stack">
        <section aria-label="Week">
          <div class="wk-head">
            <span class="wk-title">${monthLabel(days)}</span>
            <span class="wk-nav">
              ${sel !== today ? '<button type="button" class="btn sm" data-act="goToday">Today</button>' : ''}
              <button type="button" class="ibtn" data-act="week" data-n="-7" aria-label="Previous week">${icon('left')}</button>
              <button type="button" class="ibtn" data-act="week" data-n="7" aria-label="Next week">${icon('right')}</button>
            </span>
          </div>
          <div class="week">${week}</div>
        </section>
        <section aria-labelledby="plan-h">
          <div class="sh"><h2 id="plan-h">${planTitle}</h2><span class="aside">${planAside}</span></div>
          ${dTotal ? `<div class="hint hide-desk">${icon('arrowR')}<span>Swipe right to finish</span><span class="sep">·</span>${icon('arrowL')}<span>left to remind later</span></div>
          <div class="hint hide-phone">Click the circle to finish · ${icon('clock')} to remind later · click a task for details</div>` : ''}
          <div class="plan">${planBody}</div>
        </section>
        ${overdueBlock}
      </div>
      <div class="stack">
        <div class="side-card hide-phone">
          <h3>Today</h3>
          <div class="big-n">${doneToday} of ${todays.length}<small>done</small></div>
          <div class="prog" role="progressbar" aria-valuenow="${pct}" aria-valuemin="0" aria-valuemax="100" aria-label="Today's progress"><i style="width:${pct}%"></i></div>
          <div class="next-rem">${icon('bell')}<span>${nextRem ? `Next reminder: <b>${esc(fmtWhen(new Date(nextRem.remind_at)))}</b> · ${esc(nextRem.title)}` : 'No reminders coming up'}</span></div>
        </div>
        <section class="side-card cu-wrap" aria-labelledby="cu-h">
          <div class="sh"><h2 id="cu-h">Coming up</h2><a href="#/tasks" data-act="seeUpcoming" style="font-size:13px;font-weight:600;text-decoration:none">See all</a></div>
          ${cu}
        </section>
      </div>
    </div>
  </div>`;
}

export const actions = {
  day(el) { st.sel = el.dataset.d; return true; },
  week(el) { st.sel = addDays(st.sel || todayYmd(), +el.dataset.n); return true; },
  goToday() { st.sel = todayYmd(); return true; },
  moveAll() { moveToToday(store.list('task').filter(t => isOverdue(t)).map(t => t.id)); },
  newForDay() { openTaskSheet(null, { due_date: st.sel }); },
  seeUpcoming() { sessionStorage.setItem('stardesk.seg', 'upcoming'); }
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
