// How Google Calendar events look: the row on Home, the details sheet, and the line under the calendar.
import { esc, icon, openSheet } from '../ui.js';
import { todayYmd, fmtDate, fmtTime, ago, dm } from '../dates.js';
import { openTaskSheet } from '../sheets.js';
import { find, info } from '../gcal.js';

export function googleRow(it) {
  const [hm, ap] = it.time ? fmtTime(it.time).split(' ') : ['', ''];
  const open = `data-act="openG" data-id="${esc(it.id)}"`;
  const rest = it.sub.split(' · ').slice(1).join(' · ');
  return `<div class="trow grow-link"><div class="sw-card"><button type="button" class="chk" ${open} aria-label="Open ${esc(it.title)}"><span>${icon(it.join ? 'video' : 'calendar')}</span></button><button type="button" class="tb" ${open}><span class="tt">${esc(it.title)}</span><span class="tm"><span class="tagi goo">${esc(it.kind)}${rest ? ' · ' : ''}</span>${esc(rest)}</span></button><span class="tag goo">${esc(it.kind)}</span>${hm ? `<span class="tw">${hm}<small>${ap}</small></span>` : '<span class="tw any">ALL<br>DAY</span>'}</div></div>`;
}

export function openGoogle(id) {
  const e = find(id);
  if (!e) return;
  const many = e.to > e.date;
  const when = e.time
    ? (many ? `${fmtDate(e.date)}, ${fmtTime(e.time)} to ${fmtDate(e.to)}${e.end ? `, ${fmtTime(e.end)}` : ''}` : `${fmtTime(e.time)}${e.end ? ` to ${fmtTime(e.end)}` : ''}`)
    : (many ? `${fmtDate(e.date)} to ${fmtDate(e.to)}` : 'All day');
  const more = e.count - e.guests.length;
  const rows = [
    ['Where', esc(e.place)],
    ['Set up by', esc(e.by)],
    ['Guests', e.guests.length ? `${e.guests.map(esc).join(', ')}${more > 0 ? ` and ${more} more` : ''}` : ''],
    ['Your reply', { needsAction: 'Not answered yet', tentative: 'Maybe' }[e.reply] || ''],
    ['Notes', esc(e.notes).replace(/\n/g, '<br>')]
  ].filter(r => r[1]);
  const html = `<div class="tf">
    <div class="sh-top" style="margin-bottom:0"><div><h2>${esc(e.title)}</h2><p class="sh-sub">${esc(e.kind)} from Google Calendar</p></div><button type="button" class="ibtn" data-s="close" aria-label="Close">${icon('x')}</button></div>
    <div class="gx-when">${many ? '' : `<b>${esc(fmtDate(e.date))}</b>`}<span>${esc(when)}</span></div>
    ${rows.length ? `<dl class="gx">${rows.map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join('')}</dl>` : ''}
    <p class="hint" style="margin:0">To move or cancel it, open it in Google Calendar.</p>
    <div class="sh-acts">
      <button type="button" class="btn" data-s="todo">${icon('plus')}Add a to-do</button>
      <span class="sp"></span>
      ${e.link ? `<a class="btn" href="${esc(e.link)}" target="_blank" rel="noopener noreferrer">${icon('calendar')}Open in Google</a>` : ''}
      ${e.join ? `<a class="btn primary" href="${esc(e.join)}" target="_blank" rel="noopener noreferrer">${icon('video')}Join</a>` : ''}
    </div></div>`;
  openSheet(html, {
    label: e.title,
    onMount(el) {
      el.querySelector('[data-s="todo"]').addEventListener('click', () => {
        const t = todayYmd();
        openTaskSheet(null, { title: `Prepare for ${e.title}`, due_date: e.date > t ? e.date : t });
      });
    }
  });
}

// Under the month: when Google was last read, or how to turn it on.
export function googleLine(from, to) {
  const g = info();
  if (!g.on) return `<div class="gx-line">${icon('calendar')}<span>Meetings and interviews from Google can show here.</span><button type="button" class="lnk add" data-act="gSetup">Connect Google Calendar</button></div>`;
  const now = `<button type="button" class="lnk add" data-act="gNow"${g.busy ? ' disabled' : ''}>${g.busy ? 'Updating…' : 'Update now'}</button>`;
  if (g.error) return `<div class="gx-line bad">${icon('info')}<span>Google Calendar was not updated${g.at ? `. Last update ${esc(ago(g.at))}` : ''}. ${esc(g.error)}</span>${now}</div>`;
  if (!g.at) return `<div class="gx-line">${icon('calendar')}<span>Reading your Google Calendar…</span></div>`;
  const outside = from && (to < g.min || from > g.max);
  return `<div class="gx-line">${icon('calendar')}<span>${outside ? `Google events show from ${esc(dm(g.min))} to ${esc(dm(g.max))}.` : `Google Calendar updated ${esc(ago(g.at))}.`}</span>${now}</div>`;
}

// The Google Calendar card in Settings, once connected.
export function googleCard() {
  const g = info();
  return `<div class="card"><div class="set-row"><div class="tile ${g.error ? 't-amber' : 't-lime'}">${icon('calendar')}</div><div style="min-width:0"><h3>${g.error ? 'Google Calendar needs a look' : 'Google Calendar is on'}</h3>
      <p>${g.error ? esc(g.error) : g.at ? `${g.n === 1 ? '1 event' : `${g.n} events`} from ${esc(dm(g.min))} to ${esc(dm(g.max))}. Updated ${esc(ago(g.at))}.` : 'Reading your calendar…'}</p></div></div>
      <div class="acts"><button type="button" class="btn" data-act="gNow"${g.busy ? ' disabled' : ''}>${icon('refresh')}${g.busy ? 'Updating…' : 'Update now'}</button>${g.error ? `<button type="button" class="btn ghost" data-act="mailCopy">${icon('copy')}Copy the script</button>` : ''}</div></div>`;
}
