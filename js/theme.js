// Dark and light mode. The choice is kept on this device.
// 'dark' (default), 'light', or 'auto' (follows the phone or laptop setting).
const KEY = 'stardesk.theme';
const SYS = window.matchMedia('(prefers-color-scheme: light)');
const BAR = { dark: '#0B0B0C', light: '#F2F0EB' };

export const choice = () => localStorage.getItem(KEY) || 'dark';
export const current = () => (choice() === 'auto' ? (SYS.matches ? 'light' : 'dark') : choice());

export function apply() {
  const t = current();
  document.documentElement.dataset.theme = t;
  document.documentElement.style.colorScheme = t;
  const m = document.querySelector('meta[name="theme-color"]');
  if (m) m.content = BAR[t];
}

export function set(v) {
  localStorage.setItem(KEY, v);
  apply();
}

// The sun/moon button: switch to the other mode.
export function toggle() { set(current() === 'dark' ? 'light' : 'dark'); }

SYS.addEventListener('change', () => { if (choice() === 'auto') apply(); });
