// Finance › Compliance: the month's due dates grouped as late, due today, coming up and done,
// with Mark done, and the list of due dates (rules) beside it.
import * as store from '../store.js';
import { esc, icon, toast, openSheet, closeSheet } from '../ui.js';
import { todayYmd, addDays, addMonths, parseYmd, fmtDate, plural, MON_S, MON_L } from '../dates.js';
import { pageHead, empty } from '../components.js';
import { CKINDS, ckindOf, REMIND, rules, duesBetween, lateDues, statusOf, setDone, doneId, scheduleText } from '../compliance.js';

const st = { month: null, f: 'ALL', showDone: false };
export function showMonth(ym) { st.month = ym; st.f = 'ALL'; }

const TONE = { late: ['var(--red)', 'var(--red-s)'], today: ['var(--ort)', 'var(--or-s)'], soon: ['var(--amb)', 'var(--amb-s)'], done: ['var(--grn)', 'var(--grn-s)'] };
const kindTag = r => { const [l, fg, bg] = CKINDS[ckindOf(r)]; return `<span class="cp-tag" style="background:${bg};color:${fg}">${esc(l)}</span>`; };
const cap = s => (s ? s.charAt(0).toUpperCase() + s.slice(1) : '');

// "Sales return for November", "75% of the year’s tax", or the first line of the notes
function whatOf(d) {
  const r = d.rule;
  if (r.what) return `${r.what}${d.label ? ' ' + d.label : ''}`;
  return cap(d.label) || (r.notes || '').split('\n')[0];
}

function row(d, today) {
  const [s, words] = statusOf(d, today);
  const [fg, bg] = TONE[s];
  const dd = parseYmd(d.date);
  const done = s === 'done';
  const what = whatOf(d);
  const name = esc(d.rule.name);
  const [kl, kc] = CKINDS[ckindOf(d.rule)];
  return `<li class="cp-row s-${s}">
    <span class="cp-day"><b>${String(dd.getDate()).padStart(2, '0')}</b><small>${MON_S[dd.getMonth()]}</small></span>
    <span class="cp-main">
      <span class="cp-t">${kindTag(d.rule)}<b>${name}</b></span>
      <small class="cp-sub">${esc([what, `reminder ${plural(+d.rule.remind_days || 0, 'day')} before`].filter(Boolean).join(' · '))}</small>
      <small class="cp-psub"><span style="color:${kc}">${esc(kl)}</span>${what ? ` · ${esc(what)}` : ''}${s === 'late' ? ` · <span class="red">${esc(words.toLowerCase())}</span>` : ''}</small>
    </span>
    <span class="cp-st" style="color:${fg};background:${bg}">${esc(words)}</span>
    <button type="button" class="cp-btn${done ? ' on' : ''}" data-act="compDone" data-rule="${d.rule.id}" data-due="${d.date}" aria-pressed="${done}" aria-label="${done ? 'Undo' : 'Mark done'}: ${name}, ${esc(fmtDate(d.date))}">${icon('check')}<span>${done ? 'Undo' : 'Mark done'}</span></button>
  </li>`;
}

export function render(ctx, tabs) {
  const today = ctx.today;
  if (!st.month) st.month = today.slice(0, 7);
  const first = `${st.month}-01`;
  const last = addDays(addMonths(first, 1, 1), -1);
  const fd = parseYmd(first);
  const isCur = st.month === today.slice(0, 7);
  const all = rules();
  let items = duesBetween(first, last);
  // this month also carries anything still late from the months before
  if (isCur) items = [...lateDues(today).filter(d => d.date < first), ...items];
  const kinds = Object.keys(CKINDS).filter(k => all.some(r => ckindOf(r) === k));
  if (st.f !== 'ALL' && !kinds.includes(st.f)) st.f = 'ALL';
  const shown = items.filter(d => st.f === 'ALL' || ckindOf(d.rule) === st.f);
  const by = { late: [], today: [], soon: [], done: [] };
  for (const d of shown) by[statusOf(d, today)[0]].push(d);
  by.done.sort((a, b) => a.date.localeCompare(b.date));

  const nLate = items.filter(d => statusOf(d, today)[0] === 'late').length;
  const nToday = items.filter(d => statusOf(d, today)[0] === 'today').length;
  const nDone = items.filter(d => d.done).length;
  const nOpen = items.length - nDone;
  const subHtml = [`${MON_L[fd.getMonth()].toUpperCase()} ${fd.getFullYear()}`,
    nLate ? `<span class="red">${nLate} LATE</span>` : '',
    nToday ? `<span style="color:var(--ort)">${nToday} DUE TODAY</span>` : '',
    `${nOpen} OPEN`, nDone ? `${nDone} DONE` : ''].filter(Boolean).join(' · ');
  const head = pageHead({ title: 'Compliance', subHtml, action: `<button type="button" class="hadd" data-act="newRule" aria-label="Add due date">${icon('plus')}<span class="hide-phone">Add due date</span></button>` });

  if (!all.length) {
    return `${head}<div class="page">${tabs}<div class="fin-body">${empty('No due dates', 'Add the returns and payments you file every month or year, and get a reminder before each.', `<button type="button" class="btn sm primary" data-act="newRule">${icon('plus')}Add a due date</button>`)}</div></div>`;
  }

  const chips = [['ALL', 'All', ''], ...kinds.map(k => [k, CKINDS[k][0], CKINDS[k][1]])].map(([k, l, c]) => {
    const n = k === 'ALL' ? items.length : items.filter(d => ckindOf(d.rule) === k).length;
    return `<button type="button" class="chip cp-f" data-act="compF" data-v="${k}" aria-pressed="${st.f === k}">${c ? `<i style="background:${c}"></i>` : ''}${esc(l)} <span class="n">${n}</span></button>`;
  }).join('');
  const monthNav = `<div class="cp-bar">
      <div class="cp-mnav">
        <button type="button" class="ibtn" data-act="compMonth" data-n="-1" aria-label="Previous month">${icon('left')}</button>
        <h2 class="cp-mt">${MON_L[fd.getMonth()]} ${fd.getFullYear()}</h2>
        <button type="button" class="ibtn" data-act="compMonth" data-n="1" aria-label="Next month">${icon('right')}</button>
        ${isCur ? '' : '<button type="button" class="btn sm" data-act="compMonth" data-n="0">This month</button>'}
      </div>
      <div class="row-scroll cp-chips" role="group" aria-label="Show">${chips}</div>
    </div>`;

  const hideDone = !ctx.wide && !st.showDone;
  const groups = [
    ['late', 'Late', 'var(--red)'],
    ['today', `Due today · ${fmtDate(today)}`, 'var(--ort)'],
    ['soon', 'Coming up', 'var(--amb)'],
    ['done', 'Done', 'var(--grn)']
  ].filter(([k]) => by[k].length && !(k === 'done' && hideDone)).map(([k, title, c]) => `<section class="cp-grp" aria-label="${esc(title)}">
      <h3 class="cp-gh" style="color:${c}"><i style="background:${c}"></i>${esc(title)} <span class="n">${by[k].length}</span></h3>
      <ul class="cp-list">${by[k].map(d => row(d, today)).join('')}</ul>
    </section>`).join('');
  const doneBtn = !ctx.wide && by.done.length ? `<button type="button" class="cp-more" data-act="compShowDone" aria-expanded="${st.showDone}">${st.showDone ? 'Hide done' : `Show ${by.done.length} done`}</button>` : '';
  const nothing = shown.length ? '' : `<p class="hint cp-none">Nothing due in ${MON_L[fd.getMonth()]}${st.f !== 'ALL' ? ` for ${esc(CKINDS[st.f][0])}` : ''}.</p>`;

  const ruleList = `<section class="card cp-side" aria-labelledby="cp-rules-h">
      <h2 id="cp-rules-h" class="fin-h2">Due dates</h2>
      <p class="hint" style="margin:4px 0 6px">Ready for India. Change any date or reminder.</p>
      <ul class="cp-rules">${all.map(r => `<li><i style="background:${CKINDS[ckindOf(r)][1]}"></i><span class="cp-rt"><b>${esc(r.name)}</b><small>${esc(scheduleText(r))} · ${plural(+r.remind_days || 0, 'day')} notice</small></span><button type="button" class="ibtn sm" data-act="editRule" data-id="${r.id}" aria-label="Edit ${esc(r.name)}" title="Edit">${icon('pencil')}</button></li>`).join('')}</ul>
      <button type="button" class="cp-add" data-act="newRule">${icon('plus')}Add your own due date</button>
    </section>`;
  const nm = addMonths(first, 1, 1);
  const nmd = parseYmd(nm);
  const next = duesBetween(nm, addDays(addMonths(nm, 1, 1), -1));
  const nextCard = `<section class="card cp-side" aria-labelledby="cp-next-h">
      <h2 id="cp-next-h" class="sec">Next month · ${MON_L[nmd.getMonth()]}</h2>
      ${next.length ? `<ul class="cp-next">${next.map(d => `<li><b>${String(parseYmd(d.date).getDate()).padStart(2, '0')}</b><span>${esc(d.rule.name)}${d.label && !d.rule.what ? ` <small>· ${esc(d.label)}</small>` : ''}</span>${d.done ? '<small class="ok">Done</small>' : ''}</li>`).join('')}</ul>` : '<p class="hint">Nothing due.</p>'}
    </section>`;

  return `${head}
  <div class="page">
    ${tabs}
    <div class="fin-body cp-grid">
      <div class="cp-mainc">
        ${monthNav}
        ${groups}${nothing}${doneBtn}
        <p class="hint cp-foot">Filed or paid? Press Mark done. Nothing else to fill in. Due dates also show on Today and on the Calendar.</p>
      </div>
      <aside class="cp-aside">${ruleList}${nextCard}</aside>
    </div>
  </div>`;
}

// Mark a due date done, or not done, from any screen. data-rule and data-due say which.
export function toggleDue(el) {
  const ruleId = el.dataset.rule, due = el.dataset.due;
  const r = store.get(ruleId);
  const on = !store.get(doneId(ruleId, due));
  const undo = setDone(ruleId, due, on);
  toast(on ? `${r ? r.name : 'Due date'} · done` : `${r ? r.name : 'Due date'} · not done`, { actionLabel: 'Undo', action: undo });
}

export const actions = {
  compDone(el) { toggleDue(el); },
  compF(el) { st.f = el.dataset.v; return true; },
  compMonth(el) { const n = +el.dataset.n; st.month = n ? addMonths(`${st.month || todayYmd().slice(0, 7)}-01`, n, 1).slice(0, 7) : todayYmd().slice(0, 7); return true; },
  compShowDone() { st.showDone = !st.showDone; return true; },
  newRule() { openRuleForm(null); },
  editRule(el) { openRuleForm(el.dataset.id); }
};

// ---------- add / edit a due date ----------
const FREQ = [['monthly', 'Every month'], ['dates', 'Dates each year'], ['once', 'Once']];
const monthOpts = sel => MON_L.map((m, i) => `<option value="${i + 1}"${+sel === i + 1 ? ' selected' : ''}>${m}</option>`).join('');
const dateRow = (x = {}) => `<div class="cp-drow"><input class="inp" type="number" inputmode="numeric" min="1" max="31" name="dd" value="${esc(x.d || '')}" placeholder="Day" aria-label="Day"><select class="inp" name="mm" aria-label="Month">${monthOpts(x.m || 1)}</select><input type="hidden" name="dl" value="${esc(x.label || '')}"><button type="button" class="ibtn" data-s="drop" aria-label="Remove this date">${icon('x')}</button></div>`;

export function openRuleForm(id) {
  const r = id ? store.get(id) : null;
  if (id && !r) return;
  const v = r ? { ...r } : { name: '', ckind: 'GST', freq: 'monthly', day: '', dates: [], date: '', remind_days: 3, notes: '' };
  const html = `
  <form class="tf" novalidate>
    <div class="sh-top" style="margin-bottom:0"><h2>${r ? 'Edit due date' : 'Add a due date'}</h2><button type="button" class="ibtn" data-s="close" aria-label="Close">${icon('x')}</button></div>
    <label class="fl"><span>Name</span><input class="inp" name="name" value="${esc(v.name || '')}" placeholder="e.g. Professional tax, ROC annual return" autocomplete="off"></label>
    <div class="fl"><span id="cr-k">Kind</span><div class="chips-row" role="radiogroup" aria-labelledby="cr-k">${Object.entries(CKINDS).map(([k, [l]]) => `<label class="rchip"><input type="radio" name="ckind" value="${k}" ${ckindOf(v) === k ? 'checked' : ''}><span>${esc(l)}</span></label>`).join('')}</div></div>
    <div class="fl"><span id="cr-f">How often</span><div class="chips-row" role="radiogroup" aria-labelledby="cr-f">${FREQ.map(([k, l]) => `<label class="rchip"><input type="radio" name="freq" value="${k}" ${(v.freq || 'monthly') === k ? 'checked' : ''}><span>${esc(l)}</span></label>`).join('')}</div></div>
    <label class="fl" data-w="monthly"><span>Due on this day of each month</span><input class="inp" type="number" inputmode="numeric" min="1" max="31" name="day" value="${esc(v.day || '')}" placeholder="e.g. 20">${r && r.except && Object.keys(r.except).length ? `<small class="hint" style="margin:0">${esc(scheduleText({ ...r, day: v.day }))}</small>` : ''}</label>
    <div class="fl" data-w="dates"><span>Due on these dates every year</span><div class="cp-drows" data-s="drows">${(v.dates && v.dates.length ? v.dates : [{}]).map(dateRow).join('')}</div><button type="button" class="btn sm" data-s="dadd" style="align-self:flex-start">${icon('plus')}Add a date</button></div>
    <label class="fl" data-w="once"><span>Due on</span><input class="inp" type="date" name="date" value="${esc(v.date || '')}"></label>
    <div class="fl"><span id="cr-r">Remind me</span><div class="chips-row" role="radiogroup" aria-labelledby="cr-r">${REMIND.map(n => `<label class="rchip"><input type="radio" name="remind_days" value="${n}" ${+v.remind_days === n ? 'checked' : ''}><span>${plural(n, 'day')} before</span></label>`).join('')}</div><small class="hint" style="margin:0">At 10:00 AM, until you mark it done.</small></div>
    <label class="fl"><span>Notes</span><textarea class="inp" name="notes" rows="2" placeholder="Optional, e.g. portal, who files it">${esc(v.notes || '')}</textarea></label>
    <p class="ferr" data-s="err" role="alert" hidden></p>
    <div class="sh-acts">
      ${r ? `<button type="button" class="btn danger" data-s="delete">${icon('trash')}Delete</button>` : ''}
      <span class="sp"></span>
      <button type="button" class="btn" data-s="close">Cancel</button>
      <button type="submit" class="btn primary">${r ? 'Save' : 'Add due date'}</button>
    </div>
  </form>`;
  openSheet(html, {
    label: r ? 'Edit due date' : 'Add a due date',
    focus: r ? null : '[name="name"]',
    onMount(el) {
      const form = el.querySelector('form');
      const fe = form.elements;
      const err = el.querySelector('[data-s="err"]');
      const rows = el.querySelector('[data-s="drows"]');
      const freq = () => (form.querySelector('[name="freq"]:checked') || {}).value || 'monthly';
      const showW = () => el.querySelectorAll('[data-w]').forEach(w => { w.hidden = w.dataset.w !== freq(); });
      showW();
      form.querySelectorAll('[name="freq"]').forEach(x => x.addEventListener('change', showW));
      el.querySelector('[data-s="dadd"]').addEventListener('click', () => { rows.insertAdjacentHTML('beforeend', dateRow()); rows.lastElementChild.querySelector('input').focus(); });
      rows.addEventListener('click', e => {
        const b = e.target.closest('[data-s="drop"]');
        if (!b) return;
        if (rows.children.length > 1) b.closest('.cp-drow').remove();
        else b.closest('.cp-drow').querySelector('[name="dd"]').value = '';
      });
      const del = el.querySelector('[data-s="delete"]');
      if (del) del.addEventListener('click', () => {
        const snap = store.snapshot(id);
        store.remove(id);
        closeSheet();
        toast(`${r.name} deleted`, { actionLabel: 'Undo', action: () => store.restore(snap) });
      });
      form.addEventListener('submit', e => {
        e.preventDefault();
        const showErr = (msg, field) => { err.textContent = msg; err.hidden = false; if (field) field.focus(); };
        const f = freq();
        const fields = {
          name: fe.name.value.trim(), ckind: (form.querySelector('[name="ckind"]:checked') || {}).value || 'OTHER', freq: f,
          remind_days: +((form.querySelector('[name="remind_days"]:checked') || {}).value || 3), notes: fe.notes.value.trim()
        };
        if (!fields.name) return showErr('Give it a name, e.g. GSTR-9.', fe.name);
        if (f === 'monthly') {
          const day = Math.round(+fe.day.value);
          if (!(day >= 1 && day <= 31)) return showErr('Type the day of the month it is due, 1 to 31.', fe.day);
          fields.day = day;
        } else if (f === 'dates') {
          const list = [...rows.querySelectorAll('.cp-drow')].map(x => ({ d: Math.round(+x.querySelector('[name="dd"]').value), m: +x.querySelector('[name="mm"]').value, label: x.querySelector('[name="dl"]').value }))
            .filter(x => x.d >= 1 && x.d <= 31);
          if (!list.length) return showErr('Add at least one date: the day and the month.', rows.querySelector('[name="dd"]'));
          // a label belongs to its date: drop it if the date was changed
          const old = new Map((r && r.dates || []).map(x => [`${x.m}-${x.d}`, x.label || '']));
          fields.dates = list.map(x => ({ m: x.m, d: x.d, label: old.get(`${x.m}-${x.d}`) || '' }));
        } else {
          if (!fe.date.value) return showErr('Pick the date it is due.', fe.date);
          fields.date = fe.date.value;
        }
        if (r) {
          store.update(id, fields);
          toast('Saved');
        } else {
          const t = todayYmd();
          store.create('comprule', { day: null, except: null, dates: null, date: null, period: '', what: '', ...fields, from: f === 'once' && fields.date < t ? fields.date : t });
          toast(`${fields.name} added · reminder ${plural(fields.remind_days, 'day')} before`);
        }
        closeSheet();
      });
    }
  });
}
