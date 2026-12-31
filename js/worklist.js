// A person's work list: the Excel file, the email around it, and sending it.
// Sending goes through a small script in the user's own Google account. Its address and key
// live in the record { kind:'mailcfg', url, token, from }, which syncs privately and is never
// part of the app files or of a backup file.
import * as store from './store.js';
import { esc } from './ui.js';
import { todayYmd, ymd, diffDays, dmy, parseYmd, pad, MON_S, MON_L, fmtTime, hmOf } from './dates.js';
import { me } from './cats.js';
import { getCfg } from './places.js';
import { firstName } from './people.js';
import { loadExcelJS, putLogo, fileName, excelDate, argb, fill, font, line, XLSX_TYPE } from './excel.js';

const STATUS_TEXT = { not_started: 'To start', in_progress: 'In progress', waiting: 'Waiting' };
const oneLine = s => String(s || '').replace(/\s+/g, ' ').trim();
const dmyPad = d => { const x = parseYmd(d); return `${pad(x.getDate())} ${MON_S[x.getMonth()]} ${x.getFullYear()}`; };
const longDmy = d => { const x = parseYmd(d); return `${x.getDate()} ${MON_L[x.getMonth()]} ${x.getFullYear()}`; };

// ---------- what goes on the list ----------
export function workFor(personId, today = todayYmd()) {
  const mine = store.list('work').filter(w => w.person_id === personId);
  const open = mine.filter(w => w.status !== 'done')
    .map(w => ({
      title: oneLine(w.title), note: oneLine(w.notes), category: w.category || '', high: w.priority === 'high',
      start: w.start_date || null, due: w.due_date || null, status: STATUS_TEXT[w.status] || 'To start',
      days: w.due_date ? diffDays(today, w.due_date) : null
    }))
    .sort((a, b) => (a.due || '9999').localeCompare(b.due || '9999') || (b.high - a.high) || a.title.localeCompare(b.title));
  const done = mine.filter(w => w.status === 'done' && w.done_at && ymd(new Date(w.done_at)).slice(0, 7) === today.slice(0, 7))
    .map(w => ({ title: oneLine(w.title), category: w.category || '', on: ymd(new Date(w.done_at)) }))
    .sort((a, b) => b.on.localeCompare(a.on));
  return {
    today, open, done,
    late: open.filter(w => w.days !== null && w.days < 0).length,
    week: open.filter(w => w.days !== null && w.days >= 0 && w.days <= 7).length
  };
}
export const listFileName = (p, today = todayYmd()) => fileName(`Work list - ${p.name} - ${dmy(today)}.xlsx`);

// ---------- the Excel file ----------
const C = {
  band: '#0155AE', bandSub: '#CFE1F7', head: '#0B2545', tile: '#EEF3FA', tileLabel: '#4A5868', hot: '#FF6A2B',
  muted: '#6B7280', rule: '#E3E3DF', lateFill: '#FFE9DE', late: '#C2410C', soon: '#B45309',
  input: '#FFF7D6', inputLine: '#EADFAE', inputHead: '#F2D46B', green: '#15803D', ink: '#16181D'
};
const lines = (text, perLine) => (text ? Math.max(1, Math.ceil(text.length / perLine)) : 0);

export async function buildWorkList(p, today = todayYmd()) {
  const ExcelJS = await loadExcelJS();
  const L = workFor(p.id, today), cfg = getCfg(), m = me();
  const wb = new ExcelJS.Workbook();
  wb.creator = m.name; wb.created = new Date();
  const ws = wb.addWorksheet('Work list', {
    properties: { tabColor: { argb: argb(C.band) } },
    views: [{ showGridLines: false }],
    pageSetup: { paperSize: 9, orientation: 'landscape', fitToPage: true, fitToWidth: 1, fitToHeight: 0, horizontalCentered: true, margins: { left: 0.4, right: 0.4, top: 0.5, bottom: 0.5, header: 0.2, footer: 0.2 } },
    headerFooter: { oddFooter: '&C&8Page &P of &N' }
  });
  ws.columns = [2, 5, 56, 13, 10, 12, 12, 11, 13, 30, 2].map(width => ({ width }));
  const H = [10, 40, 10, 24, 36, 26, 5, 14, 20, 36, 16, 24, 26];
  H.forEach((h, i) => { ws.getRow(i + 1).height = h; });
  const each = (r1, c1, r2, c2, f) => { for (let r = r1; r <= r2; r++) for (let c = c1; c <= c2; c++) f(ws.getCell(r, c), r, c); };
  const put = (a, value, f, al = {}) => { const c = ws.getCell(a); c.value = value; c.font = font(f); c.alignment = { vertical: 'middle', ...al }; return c; };

  // logo and company
  await putLogo(wb, ws, 1.05, 1.15, 37);
  put('J2', { richText: [{ text: cfg.company, font: font({ bold: true }) }, { text: `\n${cfg.dept || 'Finance'}`, font: font({ color: C.muted }) }] }, {}, { horizontal: 'right', wrapText: true });

  // the blue band
  ['B4:I4', 'B5:I5', 'B6:I6'].forEach(r => ws.mergeCells(r));
  each(4, 2, 7, 10, c => { c.fill = fill(C.band); });
  const sub = { color: C.bandSub };
  put('B4', 'Work list', sub, { vertical: 'bottom', indent: 1 });
  put('B5', p.name.toUpperCase(), { name: 'Arial Black', size: 22, color: '#FFFFFF' }, { indent: 1 });
  put('B6', `${p.role ? `${p.role}. ` : ''}Work given by ${m.name}, ${m.title}.`, sub, { vertical: 'top', indent: 1 });
  put('J4', 'As on', sub, { vertical: 'bottom', horizontal: 'right', indent: 1 });
  put('J5', excelDate(today), { name: 'Arial Black', size: 16, color: '#FFFFFF' }, { horizontal: 'right', indent: 1 }).numFmt = 'dd mmm yyyy';

  // open work
  const first = 14, n = L.open.length, last = first + Math.max(n, 1) - 1;
  ws.mergeCells('B12:D12'); ws.mergeCells('G12:J12');
  put('B12', 'Open work', { name: 'Arial Black', size: 12, color: C.head }, { vertical: 'bottom' });
  put('G12', 'Write your update in the yellow column, then reply to this email.', { size: 9, color: C.muted }, { vertical: 'bottom', horizontal: 'right' });
  const centred = [2, 6, 7, 8];
  ['#', 'Work', 'Category', 'Priority', 'Given on', 'Due on', 'Days left', 'Status', 'Your update'].forEach((v, i) => {
    const c = ws.getCell(13, i + 2), upd = i === 8;
    c.value = v;
    c.font = font({ size: 9.5, bold: true, color: upd ? C.ink : '#FFFFFF' });
    c.fill = fill(upd ? C.inputHead : C.head);
    c.alignment = { vertical: 'middle', horizontal: centred.includes(i + 2) ? 'center' : 'left', indent: centred.includes(i + 2) ? 0 : 1 };
    c.border = { bottom: line(C.band, 'medium') };
  });
  for (let i = 0; i < Math.max(n, 1); i++) {
    const r = first + i, w = L.open[i];
    const cells = w ? [i + 1, null, w.category, w.high ? 'High' : 'Normal', w.start ? excelDate(w.start) : null, w.due ? excelDate(w.due) : null, null, w.status, null] : [null, 'Nothing open right now', null, null, null, null, null, null, null];
    cells.forEach((v, k) => {
      const c = ws.getCell(r, k + 2), col = k + 2;
      if (v !== null && v !== '') c.value = v;
      c.font = font(col === 2 ? { color: C.muted } : col === 8 ? { bold: true } : col === 5 && w ? (w.high ? { bold: true, color: C.late } : { color: C.muted }) : !w ? { color: C.muted } : {});
      c.alignment = { vertical: 'middle', horizontal: centred.includes(col) ? 'center' : 'left', indent: centred.includes(col) ? 0 : 1, wrapText: col === 3 || col === 4 || col === 10 };
      c.border = { bottom: line(col === 10 ? C.inputLine : C.rule) };
      if (col === 10) c.fill = fill(C.input);
    });
    if (w) {
      ws.getCell(r, 3).value = { richText: [{ text: w.title, font: font({ bold: true }) }, ...(w.note ? [{ text: `\n${w.note}`, font: font({ size: 9, color: C.muted }) }] : [])] };
      ws.getCell(r, 6).numFmt = 'dd mmm yyyy'; ws.getCell(r, 7).numFmt = 'dd mmm yyyy';
      const d = ws.getCell(r, 8);
      if (w.due) d.value = { formula: `G${r}-$J$5`, result: w.days };
      d.numFmt = '0;0" late";"Today"';
    }
    ws.getRow(r).height = Math.max(34, w ? lines(w.title, 50) * 13.5 + lines(w.note, 60) * 12.5 + 10 : 0);
  }

  // done this month
  let r = last + 1;
  ws.getRow(r).height = 14; r++;
  let doneRange = null;
  if (L.done.length) {
    ws.getRow(r).height = 24; ws.mergeCells(r, 2, r, 4);
    put(`B${r}`, 'Done this month', { name: 'Arial Black', size: 11, color: C.head }, { vertical: 'bottom' }); r++;
    ws.getRow(r).height = 20;
    each(r, 2, r, 10, c => { c.border = { bottom: line(C.rule) }; });
    const mh = { size: 9, bold: true, color: C.muted };
    put(`C${r}`, 'Work', mh, { indent: 1 }); put(`D${r}`, 'Category', mh, { indent: 1 }); put(`G${r}`, 'Done on', mh, { horizontal: 'center' }); r++;
    const a = r;
    for (const w of L.done) {
      ws.getRow(r).height = Math.max(22, lines(w.title, 54) * 13.5 + 8);
      each(r, 2, r, 10, c => { c.border = { bottom: line(C.rule) }; });
      put(`B${r}`, '✓', { name: 'Segoe UI Symbol', bold: true, color: C.green }, { horizontal: 'center' });
      put(`C${r}`, w.title, { color: C.muted }, { indent: 1, wrapText: true });
      put(`D${r}`, w.category || null, { color: C.muted }, { indent: 1, wrapText: true });
      put(`G${r}`, excelDate(w.on), { color: C.muted }, { horizontal: 'center' }).numFmt = 'dd mmm yyyy';
      r++;
    }
    doneRange = `C${a}:C${r - 1}`;
    ws.getRow(r).height = 12; r++;
  }

  // the four totals, worked out by Excel from the rows below
  const hr = `H${first}:H${last}`;
  const tiles = [
    [2, 3, 'Open work', `COUNT(B${first}:B${last})`, n],
    [4, 6, 'Overdue', `COUNTIF(${hr},"<0")`, L.late],
    [7, 9, 'Due in the next 7 days', `COUNTIFS(${hr},">=0",${hr},"<=7")`, L.week],
    [10, 10, 'Done this month', doneRange ? `COUNTA(${doneRange})` : null, L.done.length]
  ];
  for (const [a, b, label, formula, result] of tiles) {
    if (b > a) { ws.mergeCells(9, a, 9, b); ws.mergeCells(10, a, 10, b); }
    each(9, a, 10, b, (c, row, col) => {
      c.fill = fill(C.tile);
      c.border = { ...(row === 10 ? { bottom: line(C.band, 'medium') } : {}), ...(col === b && b < 10 ? { right: line('#FFFFFF', 'thick') } : {}) };
    });
    const lc = ws.getCell(9, a); lc.value = label; lc.font = font({ size: 9, bold: true, color: C.tileLabel }); lc.alignment = { vertical: 'bottom', indent: 1 };
    const nc = ws.getCell(10, a); nc.value = formula ? { formula, result } : 0; nc.font = font({ name: 'Arial Black', size: 22, color: C.head }); nc.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };
  }

  // colours that follow the numbers
  const cf = (ref, formula, style, priority) => ws.addConditionalFormatting({ ref, rules: [{ type: 'expression', formulae: [formula], priority, style }] });
  const cfFill = hex => ({ type: 'pattern', pattern: 'solid', bgColor: { argb: argb(hex) }, fgColor: { argb: argb(hex) } });
  cf('D9:F10', '$D$10>0', { fill: cfFill(C.hot), font: { color: { argb: argb('#0B0B0C') } } }, 1);
  cf(`H${first}:H${last}`, `$H${first}<0`, { font: { color: { argb: argb(C.late) } } }, 2);
  cf(`H${first}:H${last}`, `AND(ISNUMBER($H${first}),$H${first}>=0,$H${first}<=2)`, { font: { color: { argb: argb(C.soon) } } }, 3);
  cf(`B${first}:I${last}`, `AND(ISNUMBER($H${first}),$H${first}<0)`, { fill: cfFill(C.lateFill) }, 4);

  ws.mergeCells(r, 2, r, 10); ws.getRow(r).height = 18;
  put(`B${r}`, `Sent from Star Desk on ${dmyPad(today)} at ${fmtTime(hmOf(new Date()))}. Days left count from the "as on" date at the top.`, { size: 8.5, color: C.muted });
  ws.pageSetup.printArea = `A1:K${r - 1}`; // the footnote is for the screen, so it never prints alone on a page
  ws.pageSetup.printTitlesRow = '13:13';
  return wb.xlsx.writeBuffer();
}

// ---------- the email ----------
const dayText = n => (n < 0 ? `${-n} ${n === -1 ? 'day' : 'days'} late` : n === 0 ? 'Due today' : n === 1 ? 'Due tomorrow' : `Due in ${n} days`);
export function buildEmail(p, today = todayYmd()) {
  const L = workFor(p.id, today), cfg = getCfg(), m = me(), hi = firstName(p.name);
  const subject = `Your work list as on ${dmy(today)}: ${L.open.length} open${L.late ? `, ${L.late} overdue` : ''}`;
  const all = L.open.filter(w => w.days !== null && w.days <= 2), shown = all.slice(0, 6), more = all.length - shown.length;
  const ff = 'font-family:Arial,Helvetica,sans-serif;', big = "font-family:'Arial Black',Arial,Helvetica,sans-serif;font-weight:900;";
  const para = t => `<p style="margin:0 0 14px;${ff}font-size:15px;line-height:22px;color:#16181D">${t}</p>`;
  const tile = (label, n, hot, gap) => `${gap ? '<td width="4" style="width:4px;font-size:0;line-height:0">&nbsp;</td>' : ''}<td width="24%" valign="top" style="background:${hot ? C.hot : C.tile};border-bottom:3px solid ${hot ? C.hot : C.band};padding:10px 12px"><div style="${ff}font-size:12px;line-height:16px;font-weight:bold;color:${hot ? '#0B0B0C' : C.tileLabel}">${label}</div><div style="${big}font-size:24px;line-height:30px;color:${hot ? '#0B0B0C' : C.head}">${n}</div></td>`;
  const row = (w, i) => {
    const late = w.days < 0, top = i ? `border-top:1px solid ${C.rule};` : '', bg = late ? `background:${C.lateFill};` : '';
    const small = `${late ? 'Was due' : 'Due'} ${dmy(w.due).replace(/ \d{4}$/, '')}.${w.note ? ` ${esc(w.note)}` : ''}`;
    return `<tr><td width="110" valign="top" style="${bg}${top}padding:10px 14px;${ff}font-size:13px;line-height:20px;font-weight:bold;color:${late ? C.late : C.soon}">${dayText(w.days)}</td><td valign="top" style="${bg}${top}padding:10px 14px 10px 0;${ff}font-size:15px;line-height:20px;color:#16181D"><b>${esc(w.title)}</b><br><span style="font-size:13px;color:${C.muted}">${small}</span></td></tr>`;
  };
  const table = 'role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%"';
  const html = `<!DOCTYPE html><html><body style="margin:0;padding:0;background:#FFFFFF"><table ${table}><tr><td style="padding:12px"><table role="presentation" cellpadding="0" cellspacing="0" border="0" width="640" style="width:100%;max-width:640px"><tr><td>
<table ${table}><tr><td bgcolor="${C.band}" valign="bottom" style="background:${C.band};padding:16px 18px 14px"><div style="${ff}font-size:12px;line-height:16px;color:${C.bandSub}">Work list</div><div style="${big}font-size:22px;line-height:28px;color:#FFFFFF">${esc(p.name.toUpperCase())}</div></td><td bgcolor="${C.band}" valign="bottom" align="right" style="background:${C.band};padding:16px 18px 14px"><div style="${ff}font-size:12px;line-height:16px;color:${C.bandSub}">As on</div><div style="${big}font-size:16px;line-height:24px;color:#FFFFFF;white-space:nowrap">${dmy(today)}</div></td></tr></table>
<table ${table} style="margin:4px 0 20px"><tr>${tile('Open work', L.open.length, false, false)}${tile('Overdue', L.late, L.late > 0, true)}${tile('Next 7 days', L.week, false, true)}${tile('Done this month', L.done.length, false, true)}</tr></table>
${para(`Hi ${esc(hi)},`)}
${para(`Here is your work list as on ${longDmy(today)}. The full list is in the attached Excel file.`)}
${shown.length ? `<table ${table} style="border:1px solid ${C.rule};margin:0 0 18px">${shown.map(row).join('')}</table>${more > 0 ? para(`${more} more ${more === 1 ? 'is' : 'are'} late or due soon. See the attached file.`) : ''}` : ''}
${para('Please write your update in the yellow column of the attached file and reply to this email.')}
<p style="margin:18px 0 0;${ff}font-size:15px;line-height:22px;color:#16181D">Thanks,<br>${esc(m.name)}<br><span style="font-size:13px;color:${C.muted}">${esc(m.title)}, ${esc(cfg.company)}</span></p>
<p style="margin:22px 0 0;padding:12px 0 0;border-top:1px solid ${C.rule};${ff}font-size:12px;line-height:18px;color:${C.muted}">Sent from Star Desk</p>
</td></tr></table></td></tr></table></body></html>`;
  const text = [
    `Hi ${hi},`, '', `Here is your work list as on ${longDmy(today)}. The full list is in the attached Excel file.`, '',
    `Open work: ${L.open.length}. Overdue: ${L.late}. Next 7 days: ${L.week}. Done this month: ${L.done.length}.`,
    ...(shown.length ? ['', ...shown.map(w => `${dayText(w.days)}: ${w.title}`)] : []), '',
    'Please write your update in the yellow column of the attached file and reply to this email.', '', 'Thanks,', m.name, `${m.title}, ${cfg.company}`
  ].join('\n');
  return { subject, html, text };
}

// ---------- the user's own Google script: it sends email and reads the calendar (gcal.js) ----------
const CFG_ID = 'c1a10d04-0000-4000-8000-000000000001';
export const mailCfg = () => store.get(CFG_ID) || {};
export const mailReady = () => { const c = mailCfg(); return !!(c.url && c.token); };
function saveMailCfg(patch) { if (store.get(CFG_ID)) store.update(CFG_ID, patch); else store.create('mailcfg', patch, { id: CFG_ID }); }
export function disconnectMail() { if (store.get(CFG_ID)) store.update(CFG_ID, { url: null, from: null, token: null }); }
function mailKey() {
  let t = mailCfg().token;
  if (!t) { t = Array.from(crypto.getRandomValues(new Uint8Array(24)), b => b.toString(16).padStart(2, '0')).join(''); saveMailCfg({ token: t }); }
  return t;
}
export const SCRIPT_URL = /^https:\/\/script\.google\.com\/(a\/)?macros\/([\w.-]+\/)?s\/[\w-]+\/exec$/;

export const scriptText = () => `// Star Desk. It sends the work lists you send from Star Desk, and shows your calendar in Star Desk.
// It works from this Google account. It never adds, changes or deletes anything in your calendar.
// KEY is private: only your Star Desk knows it. Do not share this script.
const KEY = '${mailKey()}';
const COMPANY_ONLY = true; // change to false to also send to addresses outside your company

function doPost(e) {
  try {
    const d = JSON.parse(e.postData.contents);
    if (d.key !== KEY) return answer({ ok: false, error: 'key' });
    const from = Session.getEffectiveUser().getEmail();
    if (d.ping) return answer({ ok: true, from: from });
    if (d.events) {
      if (typeof Calendar === 'undefined') return answer({ ok: false, error: 'service' });
      return answer({ ok: true, events: readCalendar(String(d.events.min), String(d.events.max)) });
    }
    const to = String(d.to || '').trim();
    if (!/^[^\\s@,;<>]+@[^\\s@,;<>]+\\.[^\\s@,;<>]+$/.test(to)) return answer({ ok: false, error: 'address' });
    const domain = a => a.split('@').pop().toLowerCase();
    if (COMPANY_ONLY && domain(from) !== 'gmail.com' && domain(to) !== domain(from)) return answer({ ok: false, error: 'outside' });
    const mail = { to: to, subject: String(d.subject || 'Work list'), body: String(d.text || ''), htmlBody: String(d.html || ''), name: String(d.name || '') };
    if (d.file) mail.attachments = [Utilities.newBlob(Utilities.base64Decode(d.file.data), '${XLSX_TYPE}', d.file.name)];
    MailApp.sendEmail(mail);
    return answer({ ok: true, from: from });
  } catch (err) {
    return answer({ ok: false, error: String((err && err.message) || err) });
  }
}

// Reads the events of your main calendar between two dates. Meetings you declined are left out.
function readCalendar(min, max) {
  const out = [];
  let page = '';
  do {
    const ask = { timeMin: min, timeMax: max, singleEvents: true, orderBy: 'startTime', maxResults: 2500 };
    if (page) ask.pageToken = page;
    const r = Calendar.Events.list('primary', ask);
    (r.items || []).forEach(v => {
      const people = (v.attendees || []).filter(a => !a.resource);
      const me = people.filter(a => a.self)[0] || {};
      const others = people.filter(a => !a.self);
      if (v.status === 'cancelled' || me.responseStatus === 'declined') return;
      if (v.eventType === 'workingLocation' || v.eventType === 'birthday') return;
      const video = ((v.conferenceData || {}).entryPoints || []).filter(p => p.entryPointType === 'video')[0] || {};
      const by = v.organizer && !v.organizer.self ? v.organizer : {};
      out.push({
        id: v.id, title: v.summary || '', type: v.eventType || '', link: v.htmlLink || '',
        allDay: !!v.start.date, start: v.start.date || v.start.dateTime, end: v.end.date || v.end.dateTime,
        place: v.location || '', notes: String(v.description || '').slice(0, 1500), join: v.hangoutLink || video.uri || '',
        by: by.displayName || by.email || '', reply: me.responseStatus || '',
        count: others.length, guests: others.slice(0, 20).map(a => a.displayName || a.email || '')
      });
    });
    page = r.nextPageToken;
  } while (page);
  return out;
}

function answer(o) {
  return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
}
`;

// what to do after changing the script, so that its address stays the same
const AGAIN = 'Then choose Deploy, Manage deployments, the pencil, New version, and Deploy.';
const WHY = {
  key: 'The script has a different key. In Settings, Email and Google Calendar, copy the script again and paste it over the old one.',
  service: `The script is missing one step. Open it, press + next to Services, choose Google Calendar API and press Add. ${AGAIN}`,
  address: 'That email address does not look right.',
  outside: 'That address is outside your company, so the script did not send it. Use Share or Download for this person.'
};
export async function callScript(url, token, payload) {
  const sending = !payload.ping && !payload.events;
  if (navigator.onLine === false) throw new Error(`You are offline.${sending ? ' Nothing was sent.' : ''}`);
  let res;
  // text/plain keeps this a simple request, which is what Google's web apps accept
  try { res = await fetch(url, { method: 'POST', credentials: 'omit', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify({ ...payload, key: token }), ...(sending ? {} : { signal: AbortSignal.timeout(45000) }) }); }
  catch { throw new Error(sending ? 'No answer from the script. Look in your Sent folder before you send again.' : payload.ping ? 'No answer from the script. Check that “Who has access” is set to Anyone.' : 'No answer from Google. Check the internet and try again.'); }
  let out = null;
  try { out = JSON.parse(await res.text()); } catch { /* not our script's answer */ }
  if (!out) throw new Error('That address did not answer as the Star Desk script. Check that you pasted the web app address.');
  // a script from before the calendar was added takes the question for an email without an address
  if (payload.events && out.error === 'address') throw new Error(`Your script is from before the calendar was added. Copy the script again and paste it over the old one. Press + next to Services, choose Google Calendar API and press Add. ${AGAIN}`);
  if (!out.ok) throw new Error(WHY[out.error] || (payload.events ? `Google could not read the calendar: ${out.error}` : `Google did not send it: ${out.error}`));
  return out;
}
// Tries the pasted address first and saves it only when the script answers.
export async function connectMail(url) {
  const out = await callScript(url, mailKey(), { ping: true });
  saveMailCfg({ url, from: out.from || null });
  return out.from || '';
}
export async function sendTest() {
  const c = mailCfg(), m = me();
  await callScript(c.url, c.token, { to: c.from, name: m.name, subject: 'Star Desk test email', text: 'Email from Star Desk is working. You can now send work lists from Team work.', html: '<p style="font-family:Arial,sans-serif;font-size:15px">Email from Star Desk is working. You can now send work lists from Team work.</p>' });
}

function toBase64(buffer) {
  const u = new Uint8Array(buffer);
  let s = '';
  for (let i = 0; i < u.length; i += 8192) s += String.fromCharCode(...u.subarray(i, i + 8192));
  return btoa(s);
}
export async function sendWorkList(p) {
  const today = todayYmd(), c = mailCfg(), mail = buildEmail(p, today);
  const data = toBase64(await buildWorkList(p, today));
  await callScript(c.url, c.token, { to: p.email, name: me().name, ...mail, file: { name: listFileName(p, today), data } });
  store.update(p.id, { mailed_at: new Date().toISOString() });
}
