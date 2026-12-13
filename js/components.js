// Shared pieces of markup.
import { esc, icon, BGSTAR } from './ui.js';
import { fmtTime, ago } from './dates.js';
import { PRIO, REPEAT, isOverdue, reminderLabel, lateLabel, whenLabel } from './tasks.js';

// mode: 'plan' (time column on the left), 'date' (date in the details), 'time' (time in the details)
export function taskRow(t, { mode = 'date', today } = {}) {
  const done = !!t.done;
  const late = isOverdue(t, today);
  let col = '';
  if (mode === 'plan') {
    if (t.due_time) {
      const [hm, ap] = fmtTime(t.due_time).split(' ');
      col = `<div class="tcol"><b>${hm}</b><small>${ap}</small></div>`;
    } else col = '<div class="tcol any"><small>Any<br>time</small></div>';
  }
  const meta = [];
  if (mode === 'date') meta.push(whenLabel(t));
  if (mode === 'time' && t.due_time) meta.push(fmtTime(t.due_time));
  if (t.category) meta.push(t.category);
  if (t.notes) { const n = t.notes.split('\n')[0]; meta.push(n.length > 70 ? n.slice(0, 68) + '…' : n); }
  const pills = [];
  if (late) pills.push(`<span class="pl pl-late">${icon('clock')}${esc(lateLabel(t, today))}</span>`);
  if (t.remind_at && !done) pills.push(`<span class="pl pl-rem">${icon('bell')}${esc(reminderLabel(t))}</span>`);
  if (t.repeat && t.repeat !== 'none') pills.push(`<span class="pl pl-rep">${icon('repeat')}${esc(REPEAT[t.repeat])}</span>`);
  const tag = t.priority ? `<span class="tag ${t.priority}">${PRIO[t.priority]}</span>` : '';
  const title = esc(t.title);
  return `<div class="trow${done ? ' is-done' : ''}">${col}<div class="sw"><div class="sw-bg" aria-hidden="true"><span class="sw-l">${icon('check')}${done ? 'Not done' : 'Done'}</span><span class="sw-r">Remind later${icon('clock')}</span></div><div class="sw-card" data-swipe="${t.id}"><button type="button" class="chk${t.priority === 'high' ? ' p-high' : ''}" data-act="toggle" data-id="${t.id}" aria-label="${done ? 'Mark not done' : 'Mark done'}: ${title}"><span>${icon('check')}</span></button><button type="button" class="tb" data-act="edit" data-id="${t.id}"><span class="tt">${title}</span>${meta.length ? `<span class="tm">${esc(meta.join(' · '))}</span>` : ''}${pills.length ? `<span class="pills">${pills.join('')}</span>` : ''}</button>${tag}<button type="button" class="snz" data-act="snooze" data-id="${t.id}" aria-label="Remind me later: ${title}" title="Remind me later">${icon('clock')}</button></div></div></div>`;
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

export function pageHead({ title, sub = '', action = '' }) {
  return `<header class="hero compact">${BGSTAR}<div class="hero-row"><div><h1>${esc(title)}</h1>${sub ? `<div class="sub">${esc(sub)}</div>` : ''}</div>${action}</div></header>`;
}

export function empty(title, text, btn = '') {
  return `<div class="empty"><b>${esc(title)}</b><span>${esc(text)}</span>${btn}</div>`;
}
