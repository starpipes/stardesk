// PFD (points for discussion): things to raise with people. A point can be for several people and
// have a date to discuss it; dated points show in To do and Home, with a 10:00 AM reminder if wanted.
// Each person ticks off separately: the point is finished once it is discussed with everyone.
// After the talk each person gets an outcome: Closed, or Follow-up (a to-do on a chosen day).
import * as store from '../store.js';
import { esc, icon, toast, openSheet, closeSheet } from '../ui.js';
import { todayYmd, addDays, dm, dmy, parseYmd, DOW_S, MON_S, plural, fmtDate, fmtTime, startOfWeek } from '../dates.js';
import { pageHead, empty } from '../components.js';
import { openTaskSheet } from '../sheets.js';
import { GROUPS, GROUP_ORDER, avatar, listPeople, person, openPersonSheet, firstName, searchPeople, nameRank } from '../people.js';
import { peopleOf, doneWith, isOpenFor, openPoints as allOpen, pointsFor, openFor, byWaiting, tick, nextDateFor, namesLabel, outcomeOf, followTaskOf, followTasks, applyOutcome, setFollowUp, PFD_TIME } from '../pointsdata.js';
import { datePickerHTML, setPickerValue } from '../picker.js';
import { me } from '../cats.js';

export const openPoints = allOpen;
const st = { q: '', qa: '', showDone: false, pqDate: null, pqHigh: false, lastPerson: null, shown: null };

// ---------- Google Meet and Calendar ----------
const pad = n => String(n).padStart(2, '0');
const gcalTime = d => `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}T${pad(d.getHours())}${pad(d.getMinutes())}00`;
function meetingSlot(pid) {
  const today = todayYmd();
  const day = nextDateFor(pid, today) || today;
  const start = parseYmd(day);
  const now = new Date();
  if (day === today) start.setHours(Math.min(18, Math.max(9, now.getHours() + 1)), 0, 0, 0);
  else start.setHours(10, 0, 0, 0);
  return [start, new Date(start.getTime() + 30 * 60000)];
}
// A Google Calendar invite, filled in: title, time, the open points, and the person's email as a guest.
function calendarLink(p) {
  const open = openFor(p.id).sort(byWaiting);
  const [a, b] = meetingSlot(p.id);
  const details = `Points to discuss:\n${open.map((x, i) => `${i + 1}. ${x.text}${x.details ? ` (${x.details})` : ''}`).join('\n') || '—'}\n\nFrom Star Desk`;
  const q = new URLSearchParams({ action: 'TEMPLATE', text: `${me().name} and ${p.name}: points to discuss`, dates: `${gcalTime(a)}/${gcalTime(b)}`, details, vcon: 'meet' });
  try { q.set('ctz', Intl.DateTimeFormat().resolvedOptions().timeZone); } catch { /* the calendar's own time zone */ }
  if (p.email) q.set('add', p.email);
  return `https://calendar.google.com/calendar/render?${q.toString()}`;
}

const shortDay = d => { const x = parseYmd(d); return `${DOW_S[x.getDay()]} ${x.getDate()}`; };
const dayName = (d, today) => {
  const x = parseYmd(d);
  const base = `${DOW_S[x.getDay()]} ${x.getDate()} ${MON_S[x.getMonth()]}`;
  return d === today ? `Today · ${base}` : d === addDays(today, 1) ? `Tomorrow · ${base}` : base;
};
const lastMet = pid => pointsFor(pid).map(x => doneWith(x)[pid]).filter(Boolean).sort().pop() || null;

function shareText(p) {
  const open = openFor(p.id).sort(byWaiting);
  return `Points to discuss with ${p.name} (${dmy(todayYmd())})\n` + open.map((x, i) => `${i + 1}. ${x.text}${x.priority === 'high' ? ' (important)' : ''}${x.details ? `\n   ${x.details.replace(/\n/g, '\n   ')}` : ''}`).join('\n');
}

// one point, seen from one person's list
function pointRow(x, pid, today) {
  const done = !isOpenFor(x, pid);
  const dw = doneWith(x);
  const others = peopleOf(x).filter(id => id !== pid);
  const meta = done
    ? `Discussed ${esc(dm(dw[pid]))}${x.outcome ? ' · ' + esc(x.outcome) : ''}`
    : [`Added ${esc(dm(x.raised_on || today))}`, x.remind && x.discuss_on && x.discuss_on >= today ? 'reminder 10:00 AM' : ''].filter(Boolean).join(' · ');
  // after the talk: an open follow-up shows its date; otherwise "Closed"
  const ft = done ? followTaskOf(x, pid) : null;
  const oTag = !done ? '' : ft ? `<span class="tag pts">Follow-up · ${esc(dm(ft.due_date))}</span>` : '<span class="tag ok">Closed</span>';
  const also = others.length ? `<span class="also"><em>ALSO WITH</em>${others.map(id => {
    const p = person(id);
    const on = dw[id];
    return `<span class="wchip${on ? ' done' : ''}">${avatar(p)}${esc(p ? firstName(p.name) : 'Removed')}${on ? ` · discussed ${esc(shortDay(on))}${icon('check')}` : ' · open'}</span>`;
  }).join('')}</span>` : '';
  return `<div class="prow${done ? ' is-done' : ''}">
    <button type="button" class="chk${x.priority === 'high' ? ' p-high' : ''}" data-act="tick" data-id="${x.id}" aria-label="${done ? 'Mark not discussed' : 'Mark discussed'} with ${esc((person(pid) || {}).name || 'them')}: ${esc(x.text)}"><span>${icon('check')}</span></button>
    <button type="button" class="tb" data-act="openPoint" data-id="${x.id}">
      <span class="tt">${esc(x.text)}</span>
      ${x.details ? `<span class="pdesc">${esc(x.details)}</span>` : ''}
      <span class="tm">${meta}</span>
      ${also}
    </button>
    ${x.priority === 'high' && !done ? '<span class="tag high">High</span>' : ''}${oTag}
  </div>`;
}

function personCard(p, sel, today) {
  const open = openFor(p.id).length;
  const nd = nextDateFor(p.id, today);
  const lm = lastMet(p.id);
  const small = nd ? `<small class="soon">${nd === today ? 'today' : `next ${esc(shortDay(nd))}`}</small>` : `<small>${esc([p.role, lm ? `last ${dm(lm)}` : ''].filter(Boolean).join(' · ') || GROUPS[p.group])}</small>`;
  return `<a class="pcard" href="#/points/${p.id}" ${sel ? 'aria-current="true"' : ''}>${avatar(p, 'lg')}<span class="pc-tx"><b>${esc(p.name)}</b>${small}</span><span class="pc-n${open ? '' : ' zero'}">${open}</span></a>`;
}

// quick dates: today, tomorrow, and upcoming dates already set for this person
function quickDates(pid, today) {
  const used = [...new Set(openFor(pid).map(x => x.discuss_on).filter(d => d && d > addDays(today, 1)))].sort().slice(0, 2);
  return [['Today', today], ['Tomorrow', addDays(today, 1)], ...used.map(d => [`${shortDay(d)} ${MON_S[parseYmd(d).getMonth()]}`, d])];
}

function personPanel(p, ctx) {
  const today = ctx.today;
  const mine = pointsFor(p.id);
  const open = mine.filter(x => isOpenFor(x, p.id)).sort(byWaiting);
  const done = mine.filter(x => !isOpenFor(x, p.id)).sort((a, b) => (doneWith(b)[p.id] || '').localeCompare(doneWith(a)[p.id] || ''));
  const shownDone = st.showDone ? done.slice(0, 100) : [];
  const lm = lastMet(p.id);

  // group the open points by date
  const groups = new Map();
  for (const x of open) {
    const d = x.discuss_on || '';
    const key = !d ? 'zz' : d < today ? '0late' : d;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(x);
  }
  const body = [...groups.entries()].sort((a, b) => a[0].localeCompare(b[0])).map(([k, xs]) => {
    const late = k === '0late', none = k === 'zz';
    const label = none ? 'No date yet' : late ? 'Overdue' : dayName(k, today);
    const cls = late ? ' late' : k === today ? ' today' : '';
    return `<section class="pgrp"><h3 class="pgrp-h${cls}">${esc(label)} <span style="color:var(--fa)">· ${xs.length}</span>${none ? `<button type="button" class="btn ghost sm" data-act="setDates" data-pid="${p.id}">${icon('calendar')}Set a date</button>` : ''}</h3>
      <div class="plist2">${xs.map(x => pointRow(x, p.id, today)).join('')}</div></section>`;
  }).join('');

  return `<section class="pp" aria-label="PFD for ${esc(p.name)}">
    <div class="pp-head">
      ${ctx.wide ? '' : `<a class="ibtn" href="#/points" aria-label="Back to people">${icon('left')}</a>`}
      ${avatar(p, 'xl')}
      <div class="pp-who"><b>${esc(p.name)}</b><small>${esc([p.role, GROUPS[p.group], lm ? `last discussed ${dm(lm)}` : ''].filter(Boolean).join(' · '))}</small></div>
      <div class="pp-acts">
        <button type="button" class="btn sm primary" data-act="meet" title="Start a Google Meet now">${icon('video')}<span>Start Meet</span></button>
        <button type="button" class="btn sm" data-act="schedule" data-id="${p.id}" title="${p.email ? `Google Calendar invite to ${esc(p.email)}` : 'Google Calendar invite'}">${icon('calendar')}<span>Schedule</span></button>
        <button type="button" class="btn sm" data-act="share" data-id="${p.id}" ${open.length ? '' : 'disabled'} title="Share the list">${icon('share')}<span>Share</span></button>
        <button type="button" class="ibtn" data-act="editPerson" data-id="${p.id}" aria-label="Edit ${esc(p.name)}" title="Edit">${icon('pencil')}</button>
      </div>
    </div>
    <form class="padd" data-form="pq" data-pid="${p.id}" autocomplete="off">
      <label for="pq-in" class="vh">Add a point for ${esc(p.name)}</label>
      <input id="pq-in" name="pq" value="${esc(st.qa)}" placeholder="Add a point for ${esc(firstName(p.name))}…" enterkeyhint="done" autocomplete="off">
      <span class="padd-opts">
        ${datePickerHTML({ id: 'pq-date', value: st.pqDate || '', quick: quickDates(p.id, today), none: 'No date', label: 'Discuss on', cls: 'po-pk' })}
        <button type="button" class="po" data-act="pqPeople" title="More people, or add a description">${icon('plus')}More</button>
        <button type="button" class="po" data-act="pqHigh" aria-pressed="${st.pqHigh}">${icon('flag')}High</button>
        <button class="qa-go" type="submit" aria-label="Add point">${icon('plus')}</button>
      </span>
    </form>
    ${open.length ? body : `<div style="margin-top:16px">${empty(`Nothing to discuss with ${firstName(p.name)}`, 'Add points as they come up, so nothing is forgotten in the next meeting.')}</div>`}
    ${done.length ? `<button type="button" class="more-done" data-act="moreDone" aria-expanded="${st.showDone}" style="margin-top:18px"><span class="ok">${icon('check')}</span>Discussed with ${esc(firstName(p.name))} · ${done.length} · ${st.showDone ? 'Hide' : 'Show'}</button>
      ${shownDone.length ? `<div class="plist2">${shownDone.map(x => pointRow(x, p.id, today)).join('')}</div>` : ''}` : ''}
  </section>`;
}

export function render(ctx) {
  const today = ctx.today;
  const people = listPeople();
  const open = allOpen();
  const pid = ctx.params && ctx.params[0];
  let sel = pid ? person(pid) : null;
  // on the laptop, show someone straight away: the first person with open points
  const rank = p => ({ management: 0, auditors: 1 }[p.group] ?? 2);
  if (!sel && ctx.wide) { const ordered = people.slice().sort((a, b) => rank(a) - rank(b)); sel = ordered.find(p => openFor(p.id).length) || ordered[0] || null; }
  st.shown = sel ? sel.id : null;
  if (st.lastPerson !== st.shown) {
    st.lastPerson = st.shown; st.showDone = false; st.qa = ''; st.pqHigh = false;
    st.pqDate = sel ? nextDateFor(sel.id, today) : null;
  }

  // the people list, grouped
  const q = st.q.trim().toLowerCase();
  const fits = p => !q || nameRank(p, q) >= 0;
  const sections = [['management', 'Management'], ['auditors', 'Auditors'], ['team', 'Team and others']];
  const groupOf = p => (p.group === 'other' ? 'team' : p.group);
  const left = `<div class="pts-left">
      <label class="search">${icon('search')}<span class="vh">Find a person</span><input id="pt-q" type="search" value="${esc(st.q)}" placeholder="Find a person" autocomplete="off"></label>
      ${(q ? searchPeople(people, st.q) : sections.map(([g, label]) => [label, people.filter(p => groupOf(p) === g)])).map(([label, ps]) =>
        ps.length ? `<h2 class="sec">${esc(label)}</h2>${ps.map(p => personCard(p, sel && sel.id === p.id, today)).join('')}` : '').join('')}
      ${people.length && !people.some(fits) ? '<p class="hint">No one by that name.</p>' : ''}
      <button type="button" class="pcard dashed" data-act="addPerson">${icon('plus')}Add person</button>
    </div>`;

  const todayN = open.filter(x => x.discuss_on === today).length;
  const nextD = open.map(x => x.discuss_on).filter(d => d && d > today).sort()[0];
  const subHtml = `${open.length} TO DISCUSS${todayN ? ` · <span style="color:var(--ort)">${todayN} TODAY</span>` : ''}${nextD ? ` · NEXT ${esc(shortDay(nextD).toUpperCase())}` : ''}`;
  const head = pageHead({ title: 'PFD', subHtml, action: `<button type="button" class="hadd" data-act="newPoint" aria-label="Add point">${icon('plus')}<span class="hide-phone">Add point</span></button>` });

  if (!people.length) {
    return `${head}<div class="page">${empty('Add the people you meet', 'Add your MD, directors, auditors or team. Then keep a list of points for each of them.', `<button type="button" class="btn sm primary" data-act="addPerson">${icon('plus')}Add a person</button>`)}</div>`;
  }
  if (!ctx.wide) {
    if (sel) return `<div class="page" style="padding-top:18px">${personPanel(sel, ctx)}</div>`;
    return `${head}<div class="page">${left}</div>`;
  }
  return `${head}<div class="page"><div class="pts-cols">${left}<div style="min-width:0">${sel ? personPanel(sel, ctx) : ''}</div></div></div>`;
}

export const actions = {
  addPerson() {
    openPersonSheet(null, {
      group: 'management',
      // close first; once the sheet's history step is undone, open the new person's page
      onSaved: p => { window.addEventListener('popstate', () => { location.hash = `#/points/${p.id}`; }, { once: true }); closeSheet(); }
    });
  },
  editPerson(el) { openPersonSheet(el.dataset.id); },
  newPoint() { openPointSheet(null, { people: st.shown ? [st.shown] : [], discuss_on: st.shown ? st.pqDate : null }); },
  openPoint(el) { openPointSheet(el.dataset.id); },
  moreDone() { st.showDone = !st.showDone; return true; },
  pqHigh() { st.pqHigh = !st.pqHigh; return true; },
  pqPeople() {
    // more than one person: continue in the full sheet with what was typed
    const text = st.qa.trim();
    openPointSheet(null, { text, people: st.shown ? [st.shown] : [], discuss_on: st.pqDate, priority: st.pqHigh ? 'high' : null, pickPeople: true });
  },
  setDates(el) { openSetDateSheet(el.dataset.pid); },
  tick(el) {
    const x = store.get(el.dataset.id);
    const pid = st.shown;
    if (!x || !pid) return;
    const on = isOpenFor(x, pid);
    const undo = tick(x.id, pid, on);
    const p = person(pid);
    if (on) {
      navigator.vibrate?.(12);
      const still = peopleOf(store.get(x.id) || x).filter(id => id !== pid && !doneWith(store.get(x.id) || x)[id]);
      const who = p ? firstName(p.name) : 'them';
      const msg = still.length ? `Closed with ${who} · still open with ${namesLabel(still)}` : `Discussed and closed with ${who}`;
      toast(msg, { actions: [{ label: 'Follow-up', fn: () => openFollowSheet(x.id, pid) }, { label: 'Undo', fn: undo }], duration: 8000 });
    } else toast('Back on the list', { actionLabel: 'Undo', action: undo });
  },
  meet() { window.open('https://meet.google.com/new', '_blank', 'noopener'); },
  schedule(el) {
    const p = person(el.dataset.id);
    if (!p) return;
    window.open(calendarLink(p), '_blank', 'noopener');
    if (!p.email) toast(`Add ${firstName(p.name)}’s email in Settings to invite them`, { actionLabel: 'Add email', action: () => openPersonSheet(p.id, { focus: 'email' }), duration: 7000 });
  },
  async share(el) {
    const p = person(el.dataset.id);
    if (!p) return;
    const text = shareText(p);
    if (navigator.share) { try { await navigator.share({ text }); return; } catch (e) { if (e && e.name === 'AbortError') return; } }
    try { await navigator.clipboard.writeText(text); toast('List copied. Paste it in WhatsApp or email.'); }
    catch { toast('Could not copy the list'); }
  }
};

let qTimer = null;
export function onInput(e, ctx) {
  if (e.target.id === 'pq-in') st.qa = e.target.value;
  if (e.target.id === 'pt-q') {
    st.q = e.target.value;
    clearTimeout(qTimer);
    qTimer = setTimeout(() => ctx.render(), 120);
  }
}

export function onChange(e) {
  if (e.target.id === 'pq-date') st.pqDate = e.target.value || null;
}

export function onSubmit(e) {
  if (e.target.dataset.form !== 'pq') return;
  const pid = e.target.dataset.pid;
  let text = st.qa.trim();
  if (!pid || !text) { document.getElementById('pq-in')?.focus(); return; }
  let priority = st.pqHigh ? 'high' : null;
  if (/^!+\s*/.test(text)) { priority = 'high'; text = text.replace(/^!+\s*/, ''); }
  if (/\s!(high|imp|important)?$/i.test(text)) { priority = 'high'; text = text.replace(/\s!(high|imp|important)?$/i, ''); }
  if (!text) return;
  st.qa = ''; st.pqHigh = false;
  const today = todayYmd();
  const r = store.create('point', { text, details: '', people: [pid], person_id: pid, priority, discuss_on: st.pqDate || null, remind: !!st.pqDate, discussed_with: {}, status: 'open', raised_on: today, discussed_on: null, outcome: '' });
  toast(st.pqDate ? `Point added · ${st.pqDate === today ? 'today' : shortDay(st.pqDate)}` : 'Point added', { actionLabel: 'Undo', action: () => store.remove(r.id) });
}

// ---------- set a date for all undated points of one person ----------
function openSetDateSheet(pid) {
  const p = person(pid);
  if (!p) return;
  const today = todayYmd();
  const xs = openFor(pid).filter(x => !x.discuss_on);
  if (!xs.length) return;
  const html = `
  <div class="sh-top"><div><h2>Set a date</h2><div class="sub">${plural(xs.length, 'point')} with ${esc(p.name)} have no date yet</div></div><button type="button" class="ibtn" data-s="close" aria-label="Close">${icon('x')}</button></div>
  <div class="tf">
    <div class="chips-row">${[[today, 'Today'], [addDays(today, 1), 'Tomorrow'], [addDays(today, 2), shortDay(addDays(today, 2))], [addDays(today, 3), shortDay(addDays(today, 3))]].map(([d, l]) => `<button type="button" class="chip" data-s="d" data-v="${d}">${esc(l)}</button>`).join('')}</div>
    <label class="fl"><span>Or pick a date</span><input class="inp" type="date" data-s="pick" min="${today}"></label>
    <label class="switch"><span>Remind me at 10:00 AM that day</span><input type="checkbox" data-s="rem" checked></label>
    <div class="sh-acts"><span class="sp"></span><button type="button" class="btn" data-s="close">Cancel</button><button type="button" class="btn primary" data-s="ok" disabled>Set date</button></div>
  </div>`;
  openSheet(html, {
    label: 'Set a date',
    onMount(el) {
      let day = null;
      const ok = el.querySelector('[data-s="ok"]');
      const pick = el.querySelector('[data-s="pick"]');
      const mark = () => { el.querySelectorAll('[data-s="d"]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.v === day))); ok.disabled = !day; ok.textContent = day ? `Set ${shortDay(day)}` : 'Set date'; };
      el.querySelectorAll('[data-s="d"]').forEach(b => b.addEventListener('click', () => { day = b.dataset.v; pick.value = ''; mark(); }));
      pick.addEventListener('change', () => { day = pick.value || null; mark(); });
      mark();
      ok.addEventListener('click', () => {
        if (!day) return;
        const rem = el.querySelector('[data-s="rem"]').checked;
        const snaps = xs.map(x => store.snapshot(x.id));
        xs.forEach(x => store.update(x.id, { discuss_on: day, remind: rem }));
        closeSheet();
        toast(`${plural(xs.length, 'point')} set for ${fmtDate(day)}`, { actionLabel: 'Undo', action: () => snaps.forEach(s => store.restore(s)) });
      });
    }
  });
}

// ---------- follow up with one person: a to-do on a chosen day, 10:00 AM unless changed ----------
const followChips = today => [[addDays(today, 1), 'Tomorrow'], [addDays(startOfWeek(today), 7), 'Next week']];
const followSay = (pid, day, time) => {
  const p = person(pid);
  return day ? `Adds a to-do on <b>${esc(fmtDate(day))} at ${esc(fmtTime(time || PFD_TIME))}</b>: “Follow up with ${esc(p ? p.name : 'them')}”.` : 'Pick the day to follow up.';
};
export function openFollowSheet(id, pid) {
  const x = store.get(id);
  if (!x) return;
  const p = person(pid);
  const today = todayYmd();
  const ft = followTaskOf(x, pid);
  let day = ft ? ft.due_date : null;
  const html = `
  <div class="sh-top"><div><h2>Follow up with ${esc(p ? firstName(p.name) : 'them')}</h2><div class="sub">${esc(x.text)}</div></div><button type="button" class="ibtn" data-s="close" aria-label="Close">${icon('x')}</button></div>
  <div class="tf">
    <div class="fl"><span id="fu-dl">On</span>
      <div class="chips-row" role="group" aria-labelledby="fu-dl">${followChips(today).map(([d, l]) => `<button type="button" class="chip" data-s="d" data-v="${d}">${esc(l)}</button>`).join('')}</div>
      <input class="inp" type="date" data-s="pick" min="${today}" value="${day || ''}" aria-label="Pick a date">
    </div>
    <label class="fl"><span>Time</span><input class="inp" type="time" data-s="time" value="${ft && ft.due_time ? ft.due_time : PFD_TIME}"></label>
    <p class="oc-say" data-s="say"></p>
    <div class="sh-acts"><span class="sp"></span><button type="button" class="btn" data-s="close">Cancel</button><button type="button" class="btn primary" data-s="ok" disabled>${ft ? 'Move to-do' : 'Add to-do'}</button></div>
  </div>`;
  openSheet(html, {
    label: 'Follow up',
    onMount(el) {
      const ok = el.querySelector('[data-s="ok"]');
      const pick = el.querySelector('[data-s="pick"]');
      const time = el.querySelector('[data-s="time"]');
      const say = el.querySelector('[data-s="say"]');
      const mark = () => {
        el.querySelectorAll('[data-s="d"]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.v === day)));
        ok.disabled = !day;
        say.innerHTML = followSay(pid, day, time.value);
      };
      el.querySelectorAll('[data-s="d"]').forEach(b => b.addEventListener('click', () => { day = b.dataset.v; pick.value = day; mark(); }));
      pick.addEventListener('change', () => { day = pick.value || null; mark(); });
      time.addEventListener('change', mark);
      mark();
      ok.addEventListener('click', () => {
        if (!day) return;
        const t = time.value || PFD_TIME;
        const undo = setFollowUp(id, pid, day, t);
        closeSheet();
        toast(`Follow-up to-do · ${fmtDate(day)}, ${fmtTime(t)}`, { actionLabel: 'Undo', action: undo });
      });
    }
  });
}

// ---------- the point sheet: new or edit ----------
export function openPointSheet(id, defaults = {}, focusOutcome = false, draft = null) {
  const x = id ? store.get(id) : null;
  if (id && !x) return;
  const today = todayYmd();
  const base = { text: defaults.text || '', details: '', people: defaults.people || [], priority: defaults.priority || null, discuss_on: defaults.discuss_on || null, remind: true, outcome: '' };
  const v = draft ? { ...(x || base), ...draft } : (x ? { ...x, people: peopleOf(x) } : base);
  const dw = x ? { ...doneWith(x) } : {};
  if (draft && draft.dw) Object.assign(dw, draft.dw);
  // after the talk, per person: open (not discussed yet), closed, or follow-up on a day and time
  const oc = {};
  for (const pid of v.people) {
    const ft = x ? followTaskOf(x, pid) : null;
    oc[pid] = !dw[pid] ? { kind: 'open' } : ft ? { kind: 'follow', date: ft.due_date, time: ft.due_time || PFD_TIME } : { kind: 'closed' };
  }
  if (draft && draft.oc) Object.assign(oc, draft.oc);
  const all = listPeople();
  const chosen = new Set(v.people);
  const sel = shortDay;
  // date chips: today, tomorrow, and any upcoming dates already in use
  const used = [...new Set(allOpen().map(p => p.discuss_on).filter(d => d && d > addDays(today, 1)))].sort().slice(0, 2);
  const dates = [[today, 'Today'], [addDays(today, 1), 'Tomorrow'], ...used.map(d => [d, `${sel(d)} ${MON_S[parseYmd(d).getMonth()]}`])];
  const peopleChips = GROUP_ORDER.map(g => {
    const ps = all.filter(p => p.group === g);
    return ps.length ? `<span class="pgroup-l">${GROUPS[g].toUpperCase()}</span>${ps.map(p => `<button type="button" class="pchip" data-s="p" data-v="${p.id}" aria-pressed="${chosen.has(p.id)}">${avatar(p, 'sm')}${esc(p.name)}</button>`).join('')}` : '';
  }).join('');
  const html = `
  <form class="tf" novalidate>
    <div class="sh-top" style="margin-bottom:0"><h2>${x ? 'Point' : 'New point'}</h2><button type="button" class="ibtn" data-s="close" aria-label="Close">${icon('x')}</button></div>
    <label class="fl"><span>Heading</span><input class="inp" name="text" id="ptf-text" value="${esc(v.text)}" placeholder="What do you want to raise?" autocomplete="off" enterkeyhint="next"></label>
    <label class="fl"><span>Description <em class="optl">optional</em></span><textarea class="inp" name="details" id="ptf-details" rows="3" placeholder="Background, figures, what you need from them">${esc(v.details || '')}</textarea></label>
    <div class="fl"><span id="ptf-wl">Discuss with</span><div class="pchips" role="group" aria-labelledby="ptf-wl">${peopleChips}<button type="button" class="pchip add" data-s="addp">${icon('plus')}Add person</button></div></div>
    <div class="fl"><span id="ptf-dl">Discuss on</span>
      <div class="chips-row" role="group" aria-labelledby="ptf-dl">${dates.map(([d, l]) => `<button type="button" class="chip" data-s="d" data-v="${d}" aria-pressed="${v.discuss_on === d}">${esc(l)}</button>`).join('')}<button type="button" class="chip" data-s="d" data-v="" aria-pressed="${!v.discuss_on}">No date</button></div>
      ${datePickerHTML({ name: 'discuss_on', value: v.discuss_on || '', quick: [], none: 'Pick a date', clear: false, label: 'Pick a date', cls: 'pk-pick' })}
    </div>
    <div class="fl"><span id="ptf-pl">Priority</span><div class="segc" role="radiogroup" aria-labelledby="ptf-pl"><label><input type="radio" name="priority" value="high" ${v.priority === 'high' ? 'checked' : ''}><span>High</span></label><label><input type="radio" name="priority" value="" ${v.priority !== 'high' ? 'checked' : ''}><span>Normal</span></label></div></div>
    <label class="switch" data-s="remw"><span>Remind me at 10:00 AM that day</span><input type="checkbox" name="remind" ${v.remind !== false ? 'checked' : ''}></label>
    ${x ? `<div class="fl"><span>After the talk</span><div data-s="dlist" class="oc-list"></div></div>
    <label class="fl" data-s="owrap"><span>Outcome</span><textarea class="inp" name="outcome" id="ptf-out" rows="2" placeholder="What was decided?">${esc(v.outcome || '')}</textarea></label>` : ''}
    <div class="note">${icon('info')}<span>It shows in each person’s list. Tick it there once you have discussed it with that person.</span></div>
    <p class="ferr" data-s="err" role="alert" hidden></p>
    <div class="sh-acts">
      ${x ? `<button type="button" class="btn danger" data-s="delete">${icon('trash')}Delete</button><button type="button" class="btn" data-s="task">${icon('tasks')}Make a task</button>` : ''}
      <span class="sp"></span>
      <button type="button" class="btn" data-s="close">Cancel</button>
      <button type="submit" class="btn primary" data-s="save">${x ? 'Save' : 'Add point'}</button>
    </div>
  </form>`;
  openSheet(html, {
    label: x ? 'Point' : 'New point',
    focus: focusOutcome ? '#ptf-out' : (x ? null : (defaults.pickPeople && v.text ? null : '#ptf-text')),
    onMount(el) {
      const form = el.querySelector('form');
      const f = form.elements;
      const err = el.querySelector('[data-s="err"]');
      const save = el.querySelector('[data-s="save"]');
      const dlist = el.querySelector('[data-s="dlist"]');
      const pkDate = f.discuss_on.closest('.pk');
      const read = () => ({
        text: f.text.value.trim(), details: f.details.value.trim(), people: [...chosen],
        priority: (form.querySelector('[name="priority"]:checked') || {}).value || null,
        discuss_on: f.discuss_on.value || null, remind: f.remind.checked,
        outcome: f.outcome ? f.outcome.value.trim() : (x ? x.outcome || '' : ''), dw, oc
      });
      const refresh = () => {
        el.querySelectorAll('[data-s="p"]').forEach(b => b.setAttribute('aria-pressed', String(chosen.has(b.dataset.v))));
        let onChip = false;
        el.querySelectorAll('[data-s="d"]').forEach(b => { const on = b.dataset.v === (f.discuss_on.value || ''); if (on) onChip = true; b.setAttribute('aria-pressed', String(on)); });
        // the date button shows the date only when it is not one of the chips
        pkDate.classList.toggle('on', !onChip);
        if (onChip) pkDate.querySelector('.pk-bt').textContent = 'Pick a date';
        const hasDate = !!f.discuss_on.value;
        el.querySelector('[data-s="remw"]').hidden = !hasDate;
        if (!x) save.textContent = chosen.size > 1 ? `Add for ${chosen.size} people` : 'Add point';
        if (dlist) {
          const fchips = followChips(today);
          dlist.innerHTML = [...chosen].map(pid => {
            const p = person(pid);
            const o = oc[pid] || (oc[pid] = { kind: 'open' });
            const seg = [['open', 'Open'], ['closed', 'Closed'], ['follow', 'Follow-up']].map(([k, l]) => `<label><input type="radio" name="oc-${pid}" value="${k}" data-s="oc" data-v="${pid}" ${o.kind === k ? 'checked' : ''}><span>${l}</span></label>`).join('');
            const fu = o.kind !== 'follow' ? '' : `<div class="oc-fu">
                <div class="chips-row">${fchips.map(([d, l]) => `<button type="button" class="chip" data-s="fd" data-p="${pid}" data-v="${d}" aria-pressed="${o.date === d}">${esc(l)}</button>`).join('')}</div>
                <div class="grid2"><input class="inp" type="date" data-s="fdate" data-p="${pid}" min="${today}" value="${o.date || ''}" aria-label="Follow-up date"><input class="inp" type="time" data-s="ftime" data-p="${pid}" value="${o.time || PFD_TIME}" aria-label="Follow-up time"></div>
                <p class="oc-say">${followSay(pid, o.date, o.time)}</p></div>`;
            return `<div class="oc-card">
              <div class="oc-who">${avatar(p, 'sm')}<span><b>${esc(p ? p.name : 'Removed person')}</b><small>${dw[pid] ? `Discussed ${esc(fmtDate(dw[pid]))}` : 'Not discussed yet'}</small></span></div>
              <div class="segc" role="radiogroup" aria-label="After the talk with ${esc(p ? p.name : 'them')}">${seg}</div>${fu}</div>`;
          }).join('') || '<span class="hint" style="margin:0">Choose who to discuss it with.</span>';
          dlist.querySelectorAll('[data-s="oc"]').forEach(r => r.addEventListener('change', () => {
            const pid = r.dataset.v, o = oc[pid];
            o.kind = r.value;
            if (o.kind === 'open') delete dw[pid]; else if (!dw[pid]) dw[pid] = today;
            if (o.kind === 'follow') { if (!o.date) o.date = addDays(today, 1); if (!o.time) o.time = PFD_TIME; }
            refresh();
          }));
          dlist.querySelectorAll('[data-s="fd"]').forEach(b => b.addEventListener('click', () => { oc[b.dataset.p].date = b.dataset.v; refresh(); }));
          dlist.querySelectorAll('[data-s="fdate"]').forEach(i => i.addEventListener('change', () => { oc[i.dataset.p].date = i.value || null; refresh(); }));
          dlist.querySelectorAll('[data-s="ftime"]').forEach(i => i.addEventListener('change', () => { oc[i.dataset.p].time = i.value || PFD_TIME; refresh(); }));
        }
      };
      el.querySelectorAll('[data-s="p"]').forEach(b => b.addEventListener('click', () => { const k = b.dataset.v; if (chosen.has(k)) chosen.delete(k); else chosen.add(k); refresh(); }));
      el.querySelectorAll('[data-s="d"]').forEach(b => b.addEventListener('click', () => { setPickerValue(pkDate, b.dataset.v); refresh(); }));
      f.discuss_on.addEventListener('change', refresh);
      el.querySelector('[data-s="addp"]').addEventListener('click', () => {
        const d = read();
        const back = extra => openPointSheet(id, defaults, false, { ...d, ...extra });
        openPersonSheet(null, { group: 'management', onSaved: p => back({ people: [...d.people, p.id] }), onCancel: () => back({}) });
      });
      f.text.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); f.details.focus(); } });
      refresh();
      const del = el.querySelector('[data-s="delete"]');
      if (del) del.addEventListener('click', () => {
        const snap = store.snapshot(x.id);
        // its open follow-up to-dos go too
        const tsnaps = followTasks(x).map(t => store.snapshot(t.id));
        tsnaps.forEach(s => store.remove(s.id));
        store.remove(x.id);
        closeSheet();
        toast('Point deleted', { actionLabel: 'Undo', action: () => { tsnaps.forEach(s => store.restore(s)); store.restore(snap); } });
      });
      const mk = el.querySelector('[data-s="task"]');
      if (mk) mk.addEventListener('click', () => openTaskSheet(null, { title: read().text || x.text, due_date: f.discuss_on.value || today }));
      form.addEventListener('submit', e => {
        e.preventDefault();
        const d = read();
        if (!d.text) { err.textContent = 'Please type a heading for the point.'; err.hidden = false; f.text.focus(); return; }
        if (!d.people.length) { err.textContent = 'Choose who to discuss it with.'; err.hidden = false; return; }
        if (x) {
          const miss = d.people.find(pid => oc[pid] && oc[pid].kind === 'follow' && !oc[pid].date);
          if (miss) { const p = person(miss); err.textContent = `Pick the day to follow up with ${p ? firstName(p.name) : 'them'}.`; err.hidden = false; return; }
        }
        const keep = {};
        for (const pid of d.people) if (dw[pid]) keep[pid] = dw[pid];
        const allDone = d.people.every(pid => keep[pid]);
        const fields = {
          text: d.text, details: d.details, people: d.people, person_id: d.people[0], priority: d.priority,
          discuss_on: d.discuss_on, remind: !!d.discuss_on && d.remind,
          discussed_with: keep, status: allDone ? 'discussed' : 'open', discussed_on: allDone ? Object.values(keep).sort().pop() : null,
          outcome: d.outcome
        };
        if (x) {
          // keep the follow-up to-dos in step; people taken off the point lose theirs
          let outcomes = { ...(x.outcomes || {}) };
          const gone = Object.keys(outcomes).filter(pid => !d.people.includes(pid));
          for (const pid of [...d.people, ...gone]) {
            const o = d.people.includes(pid) ? oc[pid] || { kind: 'open' } : { kind: 'open' };
            outcomes = applyOutcome({ ...x, ...fields, outcomes }, pid, o.kind, o.date, o.time);
          }
          fields.outcomes = outcomes;
          store.update(x.id, fields);
          const fu = d.people.filter(pid => oc[pid] && oc[pid].kind === 'follow').length;
          toast(fu ? `Saved · ${plural(fu, 'follow-up to-do')}` : 'Saved');
        }
        else {
          const r = store.create('point', { ...fields, raised_on: today });
          toast(`Point added for ${namesLabel(d.people)}`, { actionLabel: 'Undo', action: () => store.remove(r.id) });
          st.qa = '';
        }
        closeSheet();
      });
    }
  });
}
