// The printed claim forms (TE-01 and TE-02): fonts, fitting the preview, and printing.
// A form is an element with class te01 and its natural width in data-w.

export function loadFormFonts() {
  if (document.getElementById('te-fonts')) return;
  const l = document.createElement('link');
  l.id = 'te-fonts'; l.rel = 'stylesheet';
  l.href = 'https://fonts.googleapis.com/css2?family=Libre+Franklin:wght@400;500;600;700&family=IBM+Plex+Mono:wght@400;500;600&display=swap';
  document.head.appendChild(l);
}

const widthOf = sheet => +sheet.dataset.w || 1030;
let bound = false;
export function fitForm() {
  const wrap = document.getElementById('te-wrap');
  const sheet = wrap && wrap.querySelector('.te01');
  if (sheet) sheet.style.zoom = String(Math.min(1, wrap.clientWidth / widthOf(sheet)));
}
// Call from a screen's mount when it shows a form.
export function showForm() {
  loadFormFonts();
  fitForm();
  if (!bound) { bound = true; window.addEventListener('resize', fitForm); }
}

export async function printForm(html, { portrait = false } = {}) {
  let root = document.getElementById('print-root');
  if (!root) { root = document.createElement('div'); root.id = 'print-root'; document.body.appendChild(root); }
  loadFormFonts();
  root.innerHTML = html;
  const sheet = root.querySelector('.te01');
  const w = widthOf(sheet);
  root.style.width = `${w}px`;
  const img = sheet.querySelector('img');
  try { if (img && img.decode) await img.decode(); } catch { /* print anyway */ }
  try { await document.fonts.ready; } catch { /* ignore */ }
  const style = document.createElement('style');
  document.head.appendChild(style);
  document.body.classList.add('printing');
  // fit onto one A4 page (1123 × 794 px less 8 mm margins); a very long claim runs on to
  // more pages instead of becoming too small to read
  const [pw, ph] = portrait ? [726, 1049] : [1055, 720];
  const wide = Math.min(1, pw / w);
  const one = Math.min(wide, ph / sheet.offsetHeight);
  const long = one < 0.58;
  sheet.classList.toggle('te-long', long);
  root.classList.toggle('long', long);
  // every page of a long claim needs its own margin
  style.textContent = `@page { size: A4 ${portrait ? 'portrait' : 'landscape'}; margin: ${long ? '10mm 8mm' : '0'}; }`;
  sheet.style.zoom = String(long ? Math.min(wide, 0.8) : one);
  const done = () => { document.body.classList.remove('printing'); style.remove(); root.innerHTML = ''; window.removeEventListener('afterprint', done); };
  window.addEventListener('afterprint', done);
  window.print();
  setTimeout(() => { if (document.body.classList.contains('printing') && !window.matchMedia('print').matches) done(); }, 60000);
}
