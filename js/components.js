// Shared pieces of markup.
import { esc, icon } from './ui.js';
import { fmtTime, ago, parseYmd, DOW_S } from './dates.js';
import { REPEAT, isOverdue, reminderLabel, sourceOf } from './tasks.js';
import { CKINDS, ckindOf } from './compliance.js';

// The time (or date) on the right of a row, in big type.
function rightCol(t, mode, late) {
  if (mode === 'date' && t.due_date) {
    const d = parseYmd(t.due_date);
    return `<span class="tw date${late ? ' late' : ''}">${DOW_S[d.getDay()].toUpperCase()} ${d.getDate()}${t.due_time ? `<small>${esc(fmtTime(t.due_time))}</small>` : ''}</span>`;
  }
  if (t.due_time) {
    const [hm, ap] = fmtTime(t.due_time).split(' ');
    return `<span class="tw${late && !t.done ? ' late' : t.priority === 'high' ? ' hi' : ''}">${hm}<small>${ap || ''}</small></span>`;
  }
  if (mode === 'none' || !t.due_date) return '';
  return '<span class="tw any">ANY<br>TIME</span>';
}

// The claims screen fills this in: the line under the monthly claim to-do ("Claims · ₹690 · 2 visits").
let claimInfo = () => 'Claims';
export const setClaimInfo = f => { claimInfo = f; };
// The same for the to-do of an outstation trip ("Claims · ₹2,980 · 5 expenses").
let tripInfo = () => 'Claims';
export const setTripInfo = f => { tripInfo = f; };

// One task. mode: 'plan' or 'time' (time on the right), 'date' (date on the right), 'none'.
export function taskRow(t, { mode = 'date', today } = {}) {
  const done = !!t.done;
  const late = isOverdue(t, today);
  const team = sourceOf(t) === 'team';
  const kind = t.link && t.link.kind;
  const pfd = kind === 'point', trip = kind === 'trip', claim = kind === 'claim' || trip;
  const high = t.priority === 'high';
  const meta = [];
  if (team) meta.push('From Team work');
  if (claim) meta.push(trip ? tripInfo(t.link.id) : claimInfo(t.link.month));
  if (t.category && !team) meta.push(t.category);
  if (t.notes) { const n = t.notes.split('\n')[0]; meta.push(n.length > 70 ? n.slice(0, 68) + '…' : n); }
  const inlParts = [];
  if (high && !done) inlParts.push('<span class="tagi high">High</span>');
  if (team) inlParts.push('<span class="tagi team">Team</span>');
  if (pfd) inlParts.push('<span class="tagi pts">PFD</span>');
  const inl = inlParts.map((s, i) => s.replace('</span>', (i < inlParts.length - 1 || meta.length) ? ' · </span>' : '</span>')).join('');
  const pills = [];
  if (t.remind_at && !done) pills.push(`<span class="pl pl-rem">${icon('bell')}${esc(reminderLabel(t))}</span>`);
  if (t.repeat && t.repeat !== 'none') pills.push(`<span class="pl pl-rep">${icon('repeat')}${esc(REPEAT[t.repeat])}</span>`);
  const go = claim && !done ? `<button type="button" class="tgo" data-act="openClaim" ${trip ? `data-trip="${esc(t.link.id)}"` : `data-m="${esc(t.link.month)}"`}>${icon('receipt')}Open claim</button>` : '';
  const tags = `${go}${team ? '<span class="tag team">Team</span>' : ''}${pfd ? '<span class="tag pts">PFD</span>' : ''}${claim ? '<span class="tag clm">Claim</span>' : ''}${high && !done ? '<span class="tag high">High</span>' : ''}`;
  const title = esc(t.title);
  return `<div class="trow${done ? ' is-done' : ''}"><div class="sw"><div class="sw-bg" aria-hidden="true"><span class="sw-l">${icon('check')}${done ? 'Not done' : 'Done'}</span><span class="sw-r">Remind later${icon('clock')}</span></div><div class="sw-card" data-swipe="${t.id}"><button type="button" class="chk${high ? ' p-high' : ''}${late && !done ? ' late' : ''}" data-act="toggle" data-id="${t.id}" aria-label="${done ? 'Mark not done' : 'Mark done'}: ${title}"><span>${icon('check')}</span></button><button type="button" class="tb" data-act="edit" data-id="${t.id}"><span class="tt">${title}</span>${meta.length || inl ? `<span class="tm">${inl}${esc(meta.join(' · '))}</span>` : ''}${pills.length ? `<span class="pills">${pills.join('')}</span>` : ''}</button>${tags}${rightCol(t, mode, late)}<button type="button" class="snz" data-act="snooze" data-id="${t.id}" aria-label="Remind me later: ${title}" title="Remind me later">${icon('clock')}</button></div></div></div>`;
}

// A row for points set for a day: not a task, it opens the points list.
export function pointsRow(d, { names, href, mode = 'time', late = false } = {}) {
  const dd = parseYmd(d.date);
  const right = mode === 'date' ? `<span class="tw date${late ? ' late' : ''}">${DOW_S[dd.getDay()].toUpperCase()} ${dd.getDate()}</span>` : (d.remind ? '<span class="tw">10:00<small>AM</small></span>' : '<span class="tw any">ANY<br>TIME</span>');
  return `<div class="trow prow-link"><div class="sw-card"><button type="button" class="chk" data-act="goto" data-href="${href}" aria-label="Open the PFD list for ${esc(names)}"><span>${icon('chat')}</span></button><button type="button" class="tb" data-act="goto" data-href="${href}"><span class="tt">Discuss with ${esc(names)}</span><span class="tm"><span class="tagi pts">PFD · </span>${d.count === 1 ? '1 point' : d.count + ' points'} to discuss · opens the list</span></button><span class="tag pts">PFD</span>${d.high ? '<span class="tag high">High</span>' : ''}${right}</div></div>`;
}

// A compliance due date in a list of tasks: the circle marks it done, the text opens Compliance.
export function compRow(d, { mode = 'time', late = false } = {}) {
  const done = !!d.done;
  const kl = CKINDS[ckindOf(d.rule)][0];
  const name = esc(d.rule.name);
  const what = d.rule.what ? `${d.rule.what}${d.label ? ' ' + d.label : ''}` : (d.label ? d.label.charAt(0).toUpperCase() + d.label.slice(1) : 'Compliance due date');
  const dd = parseYmd(d.date);
  const right = mode === 'date' ? `<span class="tw date${late ? ' late' : ''}">${DOW_S[dd.getDay()].toUpperCase()} ${dd.getDate()}</span>` : '<span class="tw any">DUE</span>';
  return `<div class="trow cprow-link${done ? ' is-done' : ''}"><div class="sw-card"><button type="button" class="chk${late && !done ? ' late' : ''}" data-act="compDone" data-rule="${d.rule.id}" data-due="${d.date}" aria-label="${done ? 'Mark not done' : 'Mark done'}: ${name}"><span>${icon('check')}</span></button><button type="button" class="tb" data-act="openComp" data-due="${d.date}"><span class="tt">${name}</span><span class="tm"><span class="tagi comp">${esc(kl)} · </span>${esc(what)}</span></button><span class="tag comp">${esc(kl)}</span>${right}</div></div>`;
}

export function syncInfo(s) {
  switch (s.status) {
    case 'synced': return { icon: 'cloudCheck', tone: 'ok', label: 'Synced' + (s.lastSync ? ' · ' + ago(s.lastSync) : '') };
    case 'syncing': return { icon: 'cloud', tone: 'busy', label: 'Syncing…' };
    case 'offline': return { icon: 'cloudOff', tone: 'warn', label: 'Offline · saved on this device' };
    case 'error': return { icon: 'cloudOff', tone: 'warn', label: 'Sync problem · saved on this device' };
    case 'signedout': return { icon: 'cloudOff', tone: 'warn', label: 'Not signed in · saved on this device' };
    default: return { icon: 'device', tone: 'local', label: 'Saved on this device' };
  }
}

// Big page title with an orange full stop. subHtml is trusted markup; sub is plain text.
export function pageHead({ title, sub = '', subHtml = '', action = '' }) {
  const s = subHtml || (sub ? esc(sub) : '');
  return `<header class="ph"><div class="ph-l"><h1>${esc(title)}<i>.</i></h1>${s ? `<div class="sub">${s}</div>` : ''}</div>${action}</header>`;
}

// Finance has two screens: a switch between them.
export function financeTabs(active) {
  return `<nav class="segs fin-tabs" aria-label="Finance"><a href="#/facilities" ${active === 'facilities' ? 'aria-current="page"' : ''}>Facilities</a><a href="#/loans" ${active === 'loans' ? 'aria-current="page"' : ''}>Term loans</a></nav>`;
}

export function empty(title, text, btn = '') {
  return `<div class="empty"><b>${esc(title)}</b><span>${esc(text)}</span>${btn}</div>`;
}
