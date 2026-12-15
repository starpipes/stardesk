// The sign-in page. Each phone or laptop signs in once and then stays signed in.
import * as sync from './sync.js';
import { esc, icon, toast } from './ui.js';
import { me } from './cats.js';

const OUTLINE = '<polygon points="50,4 61,37 96,37 68,58 79,92 50,71 21,92 32,58 4,37 39,37" fill="none" stroke="currentColor" stroke-linejoin="round"/>';
const MODULES = ['To do', 'Team work', 'Points', 'Calendar', 'Finance', 'Visits & claims'];
const root = () => document.getElementById('gate');
let mode = null; // 'signin' | 'sent' | 'newpass'
let busy = false;

const hasSavedSession = () => { try { return !!localStorage.getItem('stardesk.auth'); } catch { return false; } };

// Signing in is needed when sync is set up and this device has no session.
export function needed() {
  if (!sync.configured()) return false;
  const s = sync.getState();
  if (s.recovering) return true;
  if (s.user) return false;
  if (s.status === 'signedout') return true;
  return !hasSavedSession();
}

function pwField(id, label, autocomplete, placeholder) {
  return `<div class="g-fl"><label for="${id}">${label}</label><span class="g-pw"><input class="g-inp" type="password" id="${id}" name="password" autocomplete="${autocomplete}" placeholder="${placeholder}" required><button type="button" class="g-eye" data-g="eye" aria-label="Show password" aria-pressed="false" title="Show password">${icon('eye', 'eye-on')}${icon('eyeOff', 'eye-off')}</button></span></div>`;
}

function formHTML() {
  if (mode === 'newpass') {
    return `<form class="g-in" data-g="newpass" novalidate>
      <h1>NEW PASSWORD<i>.</i></h1>
      <p class="g-sub">Choose a new password for Star Desk. Use at least 8 characters.</p>
      ${pwField('g-pass', 'New password', 'new-password', 'At least 8 characters')}
      <p class="g-err" role="alert" hidden></p>
      <button type="submit" class="g-go"${busy ? ' disabled' : ''}>SAVE AND OPEN${icon('arrowR')}</button>
    </form>`;
  }
  if (mode === 'sent') {
    return `<div class="g-in">
      <h1>CHECK YOUR EMAIL<i>.</i></h1>
      <p class="g-sub">We sent a link to set a new password. Open it on this device. It brings you back here.</p>
      <button type="button" class="g-go" data-g="back">BACK TO SIGN IN${icon('arrowR')}</button>
    </div>`;
  }
  return `<form class="g-in" data-g="signin" novalidate>
    <h1>SIGN IN<i>.</i></h1>
    <p class="g-sub g-phone">STAR PIPES AND FITTINGS · FINANCE DESK</p>
    <p class="g-sub g-desk">Sign in to keep your phone and laptop in step.</p>
    <div class="g-fl"><label for="g-email">Email</label><input class="g-inp" type="email" id="g-email" name="email" autocomplete="username" inputmode="email" placeholder="you@starpipe.in" required></div>
    ${pwField('g-pass', 'Password', 'current-password', 'Your password')}
    <p class="g-err" role="alert" hidden></p>
    <button type="submit" class="g-go"${busy ? ' disabled' : ''}>${busy ? 'SIGNING IN…' : `SIGN IN${icon('arrowR')}`}</button>
    <button type="button" class="g-link" data-g="forgot">Forgot password? Email me a link</button>
  </form>`;
}

function pageHTML() {
  const name = me().name;
  return `<div class="gate">
    <section class="g-brand" aria-label="Star Desk">
      <svg class="g-big" viewBox="0 0 100 100" aria-hidden="true">${OUTLINE}</svg>
      <div class="g-co"><svg viewBox="0 0 100 100" aria-hidden="true">${OUTLINE}</svg><span>STAR PIPES AND FITTINGS</span></div>
      <div class="g-hero">
        <p>FINANCE DESK OF ${esc(name.toUpperCase())}</p>
        <div class="g-word">STAR<br>DESK.</div>
        <ul class="g-pills">${MODULES.map(m => `<li>${esc(m.toUpperCase())}</li>`).join('')}</ul>
      </div>
    </section>
    <section class="g-side">
      <svg class="g-ghost" viewBox="0 0 100 100" aria-hidden="true">${OUTLINE}</svg>
      <div class="g-top"><svg viewBox="0 0 100 100" aria-hidden="true">${OUTLINE}</svg><span>STAR DESK</span></div>
      <div class="g-body">${formHTML()}</div>
    </section>
  </div>`;
}

function draw(focusId = null) {
  const el = root();
  const keepEmail = el.querySelector('#g-email') ? el.querySelector('#g-email').value : '';
  el.innerHTML = pageHTML();
  const em = el.querySelector('#g-email');
  if (em && keepEmail) em.value = keepEmail;
  const f = focusId && el.querySelector(focusId);
  if (f) f.focus({ preventScroll: true });
}

export function show() {
  document.body.classList.add('gated');
  const want = sync.getState().recovering ? 'newpass' : (mode === 'sent' ? 'sent' : 'signin');
  if (mode === want && root().firstChild) return;
  mode = want;
  draw(window.matchMedia('(pointer: fine)').matches ? (mode === 'newpass' ? '#g-pass' : '#g-email') : null);
}
export function hide() {
  if (!document.body.classList.contains('gated')) return;
  document.body.classList.remove('gated');
  root().innerHTML = '';
  mode = null;
}

function showErr(msg) {
  const p = root().querySelector('.g-err');
  if (p) { p.textContent = msg; p.hidden = false; }
}
function setBusy(on, label) {
  busy = on;
  const b = root().querySelector('.g-go');
  if (b) { b.disabled = on; if (on && label) b.textContent = label; }
}

root().addEventListener('click', async e => {
  const b = e.target.closest('[data-g]');
  if (!b) return;
  const g = b.dataset.g;
  if (g === 'eye') {
    const inp = b.parentElement.querySelector('input');
    const show = inp.type === 'password';
    inp.type = show ? 'text' : 'password';
    b.setAttribute('aria-pressed', String(show));
    b.setAttribute('aria-label', show ? 'Hide password' : 'Show password');
    b.title = show ? 'Hide password' : 'Show password';
    return;
  }
  if (g === 'back') { mode = 'signin'; draw('#g-email'); return; }
  if (g === 'forgot') {
    const email = root().querySelector('#g-email').value.trim();
    if (!/^\S+@\S+\.\S+$/.test(email)) { showErr('Type your email above first, then tap the link again.'); root().querySelector('#g-email').focus(); return; }
    try {
      b.disabled = true;
      await sync.resetPassword(email);
      mode = 'sent'; draw();
    } catch (err) { b.disabled = false; showErr(err.message || 'Could not send the email. Try again in a minute.'); }
  }
});

root().addEventListener('submit', async e => {
  e.preventDefault();
  const form = e.target;
  if (busy) return;
  if (form.dataset.g === 'signin') {
    const email = form.elements.email.value.trim();
    const password = form.elements.password.value;
    if (!email || !password) { showErr('Enter your email and password.'); (email ? form.elements.password : form.elements.email).focus(); return; }
    setBusy(true, 'SIGNING IN…');
    try {
      await sync.signIn(email, password);
      toast('Signed in. Syncing…');
    } catch (err) {
      setBusy(false);
      const b = root().querySelector('.g-go');
      if (b) b.innerHTML = `SIGN IN${icon('arrowR')}`;
      showErr(/invalid/i.test(err.message || '') ? 'That email and password do not match. Try again.' : (err.message || 'Could not sign in. Check the internet and try again.'));
    }
    busy = false;
  } else if (form.dataset.g === 'newpass') {
    const password = form.elements.password.value;
    if (password.length < 8) { showErr('Use at least 8 characters.'); form.elements.password.focus(); return; }
    setBusy(true, 'SAVING…');
    try { await sync.updatePassword(password); toast('New password saved'); }
    catch (err) { setBusy(false); showErr(err.message || 'Could not save the password.'); }
    busy = false;
  }
});
