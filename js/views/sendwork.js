// The "Send work list" sheet in Team work, and the Email part of Settings.
import * as store from '../store.js';
import { esc, icon, toast, openSheet, closeSheet } from '../ui.js';
import { todayYmd, ymd, dm } from '../dates.js';
import { avatar, listPeople, byName, firstName } from '../people.js';
import { loadExcelJS, saveFile, XLSX_TYPE } from '../excel.js';
import { workFor, listFileName, buildWorkList, sendWorkList, mailReady, mailCfg, scriptText, connectMail, sendTest, disconnectMail, SCRIPT_URL } from '../worklist.js';
import { refresh as readGoogle } from '../gcal.js';
import { googleCard } from './gcal.js';

const EMAIL = /^\S+@\S+\.\S+$/;
const canShare = () => { try { return !!navigator.canShare && navigator.canShare({ files: [new File(['x'], 'x.xlsx', { type: XLSX_TYPE })] }); } catch { return false; } };

export function openSendSheet(personId = null) {
  const today = todayYmd(), ready = mailReady(), share = canShare();
  const people = listPeople().map(p => ({ p, L: workFor(p.id, today) })).filter(x => x.L.open.length || x.p.id === personId).sort((a, b) => byName(a.p, b.p));
  const one = personId ? people.find(x => x.p.id === personId) : null;
  const rows = one ? [one] : people;
  const row = ({ p, L }) => {
    const sent = p.mailed_at ? `Sent ${ymd(new Date(p.mailed_at)) === today ? 'today' : dm(ymd(new Date(p.mailed_at)))}` : '';
    const on = one || L.late || L.week;
    return `<div class="ml-r" data-id="${p.id}">
      <label class="ml-l"><input type="checkbox" value="${p.id}" ${on ? 'checked' : ''}>${avatar(p)}<span class="ml-t"><b>${esc(p.name)}</b><small>${L.open.length} open${L.late ? `, <span class="red">${L.late} overdue</span>` : ''}${L.done.length ? `, ${L.done.length} done this month` : ''}</small></span></label>
      <span class="ml-s" data-s="state">${esc(sent)}</span>
      ${p.email ? `<span class="ml-m">${esc(p.email)}</span>` : `<input class="inp ml-m" type="email" inputmode="email" data-email="${p.id}" placeholder="Add an email address" aria-label="Email of ${esc(p.name)}" autocomplete="off">`}
    </div>`;
  };
  const html = `
  <form class="tf" novalidate>
    <div class="sh-top" style="margin-bottom:0"><div><h2>Send work list</h2><p class="sh-sub">Each person gets only their own list, as an Excel file.</p></div><button type="button" class="ibtn" data-s="close" aria-label="Close">${icon('x')}</button></div>
    ${rows.length ? `<div class="ml">${rows.map(row).join('')}</div>` : '<p class="hint">No one has open work right now.</p>'}
    <div class="note" style="margin-top:0">${icon('info')}<span>${ready ? `Goes from <b>${esc(mailCfg().from || 'your work account')}</b>. Replies come back to you. ` : `${share ? 'Share and Download work' : 'Download works'} now. To send straight from the app, <button type="button" class="lnk" data-s="setup">set up email once</button>. `}Notes on the work are included. Your progress updates are not.</span></div>
    <p class="ferr" data-s="err" role="alert" hidden></p>
    <div class="sh-acts">
      <button type="button" class="btn" data-s="down">${icon('download')}Download</button>
      ${share ? `<button type="button" class="btn${ready ? '' : ' primary'}" data-s="share">${icon('share')}Share</button>` : ''}
      <span class="sp"></span>
      ${ready ? `<button type="submit" class="btn primary" data-s="send">${icon('mail')}<span data-s="sl">Send</span></button>` : ''}
    </div>
  </form>`;
  openSheet(html, {
    label: 'Send work list',
    onMount(el) {
      loadExcelJS().catch(() => {}); // ready by the time a button is tapped
      const $ = s => el.querySelector(`[data-s="${s}"]`);
      const form = el.querySelector('form'), err = $('err'), sl = $('sl');
      const picked = () => [...el.querySelectorAll('.ml input[type="checkbox"]:checked')].map(b => store.get(b.value)).filter(Boolean);
      const fail = m => { err.textContent = m; err.hidden = !m; };
      let busy = false;
      const paint = () => {
        const n = picked().length;
        if (sl) sl.textContent = busy ? 'Sending…' : n > 1 ? `Send ${n} emails` : 'Send email';
        ['send', 'down', 'share'].forEach(k => { const b = $(k); if (b) b.disabled = busy || !n || (k === 'share' && n !== 1); });
        if ($('share')) $('share').title = n > 1 ? 'Tick one person to share' : '';
      };
      const state = (id, text, cls = '') => { const s = el.querySelector(`.ml-r[data-id="${id}"] [data-s="state"]`); if (s) { s.textContent = text; s.className = `ml-s ${cls}`; } };
      el.addEventListener('change', e => {
        const id = e.target.dataset.email;
        if (id) {
          const v = e.target.value.trim();
          if (v && !EMAIL.test(v)) { fail('That email does not look right.'); return; }
          store.update(id, { email: v }); fail('');
        }
        paint();
      });
      paint();
      const setup = $('setup');
      if (setup) setup.addEventListener('click', () => { window.addEventListener('popstate', () => { location.hash = '#/more/email'; }, { once: true }); closeSheet(); });

      $('down').addEventListener('click', async () => {
        busy = true; fail(''); paint();
        try {
          const ps = picked();
          for (const p of ps) { saveFile(await buildWorkList(p, today), listFileName(p, today)); if (ps.length > 1) await new Promise(r => setTimeout(r, 400)); }
          toast(ps.length > 1 ? `${ps.length} Excel files saved to your downloads` : 'Excel file saved to your downloads');
        } catch (e) { console.warn(e); fail(e.message || 'The Excel file could not be made.'); }
        busy = false; paint();
      });
      if ($('share')) $('share').addEventListener('click', async () => {
        const p = picked()[0];
        if (!p) return;
        busy = true; fail(''); paint();
        try {
          const file = new File([await buildWorkList(p, today)], listFileName(p, today), { type: XLSX_TYPE });
          await navigator.share({ files: [file], title: `Work list for ${p.name}` });
        } catch (e) { if (e.name !== 'AbortError') { console.warn(e); fail(e.name === 'NotAllowedError' ? 'The file is ready now. Tap Share once more.' : e.message || 'Could not share the file.'); } }
        busy = false; paint();
      });
      form.addEventListener('submit', async e => {
        e.preventDefault();
        if (!ready || busy) return;
        const ps = picked();
        const no = ps.find(p => !EMAIL.test(p.email || ''));
        if (no) { fail(`Add an email address for ${no.name}, or untick them.`); const box = el.querySelector(`[data-email="${no.id}"]`); if (box) box.focus(); return; }
        busy = true; fail(''); paint();
        let ok = 0; const bad = [];
        for (const p of ps) {
          state(p.id, 'Sending…');
          try { await sendWorkList(p); ok++; state(p.id, 'Sent', 'ok'); const b = el.querySelector(`.ml-r[data-id="${p.id}"] input[type="checkbox"]`); if (b) b.checked = false; }
          catch (x) { console.warn(x); bad.push([p, x.message]); state(p.id, 'Not sent', 'bad'); }
        }
        busy = false; paint();
        if (!bad.length) { if (document.contains(el)) closeSheet(); toast(ok === 1 ? `Work list sent to ${ps[0].name}` : `${ok} work lists sent`); }
        else { fail(`${ok ? `${ok} sent. ` : ''}Not sent to ${bad.map(b => firstName(b[0].name)).join(', ')}. ${bad[0][1]}`); }
      });
    }
  });
}

// ---------- Settings, Email and Google Calendar ----------
export function emailSub() { return mailReady() ? `On, from ${mailCfg().from || 'your work account'}` : 'Show your meetings, send work lists'; }
export function emailCards() {
  if (mailReady()) {
    return `${googleCard()}<div class="card"><div class="set-row"><div class="tile t-green">${icon('mail')}</div><div style="min-width:0"><h3>Email is on</h3><p>Work lists go from <b>${esc(mailCfg().from || 'your work account')}</b>. Replies come back to you.</p></div></div>
      <div class="acts"><button type="button" class="btn primary" data-act="mailTest">${icon('mail')}Send me a test</button><button type="button" class="btn ghost" data-act="mailOff">Disconnect</button></div></div>
      <div class="note">${icon('info')}<span>Star Desk only reads your calendar. The events stay on this device. This connection is kept in your private account and is left out of backup files.</span></div>`;
  }
  return `<div class="card">
      <div class="set-row"><div class="tile t-blue">${icon('mail')}</div><div><h3>Connect your work account</h3><p>Shows your Google Calendar in Star Desk and sends work lists by email. A one-time setup, about 5 minutes on the laptop. Star Desk never sees your password.</p></div></div>
      <ol class="stp">
        <li><b>Copy the script</b><p>It is made for you, with a private key inside. Don’t share it.</p><button type="button" class="btn sm" data-act="mailCopy">${icon('copy')}Copy the script</button></li>
        <li><b>Paste it at script.google.com</b><p>Sign in with your work account and choose New project. Clear what is there, paste, and save.</p><a class="btn sm" href="https://script.google.com/home" target="_blank" rel="noopener">${icon('link')}Open script.google.com</a></li>
        <li><b>Add the calendar</b><p>On the left of the same page, press + next to Services. Choose Google Calendar API and press Add.</p></li>
        <li><b>Deploy it</b><p>Choose Deploy, New deployment, Web app. Set “Execute as” to Me and “Who has access” to Anyone. Then Deploy and allow access. Google will say it can edit your calendar, but this script only reads it.</p></li>
        <li><b>Paste the web app address here</b><form data-form="mail" novalidate><input class="inp" type="url" name="url" id="ml-url" placeholder="https://script.google.com/…/exec" aria-label="Web app address" autocomplete="off" data-keep><p class="ferr" data-s="merr" role="alert" hidden></p><button type="submit" class="btn sm primary">Connect</button></form></li>
      </ol>
    </div>
    <div class="note">${icon('info')}<span>If “Anyone” is not in the list, your company account blocks it, so ask IT. Without this setup, you can still download work lists from Team work.</span></div>`;
}
export const mailActions = {
  async mailCopy() {
    try { await navigator.clipboard.writeText(scriptText()); toast('Script copied. Paste it at script.google.com'); }
    catch { toast('Could not copy. Allow the clipboard for this app and try again.', { duration: 6000 }); }
  },
  async mailTest(el) {
    el.disabled = true;
    try { await sendTest(); toast(`Test sent to ${mailCfg().from}`); }
    catch (e) { toast(e.message, { duration: 8000 }); }
    el.disabled = false;
  },
  mailOff() {
    openSheet(`<div class="tf"><div class="sh-top" style="margin-bottom:0"><h2>Disconnect Google?</h2><button type="button" class="ibtn" data-s="close" aria-label="Close">${icon('x')}</button></div>
      <p class="hint" style="margin:0">Star Desk stops sending email and showing your Google Calendar. To connect again you will need to copy the script again, because its key changes.</p>
      <div class="sh-acts"><span class="sp"></span><button type="button" class="btn" data-s="close">Cancel</button><button type="button" class="btn danger" data-s="ok">Disconnect</button></div></div>`, {
      label: 'Disconnect Google',
      onMount(el) { el.querySelector('[data-s="ok"]').addEventListener('click', () => { disconnectMail(); readGoogle(); closeSheet(); toast('Google disconnected'); }); }
    });
  }
};
export async function mailSubmit(form) {
  const url = form.elements.url.value.trim().replace(/[?#].*$/, ''), err = form.querySelector('[data-s="merr"]'), btn = form.querySelector('[type="submit"]');
  const fail = m => { err.textContent = m; err.hidden = !m; };
  if (!SCRIPT_URL.test(url)) { fail('Paste the Web app address. It starts with https://script.google.com and ends with /exec.'); return; }
  fail(''); btn.disabled = true; btn.textContent = 'Checking…';
  try { const from = await connectMail(url); toast(`Connected${from ? ` to ${from}` : ''}`); readGoogle(true); }
  catch (e) { fail(e.message); btn.disabled = false; btn.textContent = 'Connect'; }
}
