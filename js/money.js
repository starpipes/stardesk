// Rupee amounts: Indian digit grouping (₹12,34,567), lakh / crore short forms,
// and reading what people type ("12.5 L", "1.2 cr", "1,20,000").
const trim2 = v => (Math.round(v * 100) / 100).toFixed(2).replace(/\.?0+$/, '');

export function fmtINR(n, dec = 0) {
  if (n === null || n === undefined || n === '' || isNaN(n)) return '—';
  const neg = n < 0;
  const [i, f] = Math.abs(+n).toFixed(dec).split('.');
  const last3 = i.slice(-3), rest = i.slice(0, -3);
  const grp = rest ? rest.replace(/\B(?=(\d{2})+(?!\d))/g, ',') + ',' + last3 : last3;
  return `${neg ? '−' : ''}₹${grp}${f ? '.' + f : ''}`;
}

export function fmtShort(n) {
  if (n === null || n === undefined || n === '' || isNaN(n)) return '—';
  const a = Math.abs(n), s = n < 0 ? '−' : '';
  if (a >= 1e7) return `${s}₹${trim2(a / 1e7)} Cr`;
  if (a >= 1e5) return `${s}₹${trim2(a / 1e5)} L`;
  return fmtINR(n);
}

// Returns a number, null for an empty box, or NaN when it can't be read.
export function parseAmount(s) {
  if (typeof s === 'number') return s;
  let t = String(s ?? '').trim().toLowerCase().replace(/[₹,\s]/g, '').replace(/^rs\.?/, '');
  if (!t) return null;
  const m = t.match(/^(-?\d*\.?\d+)(cr|crore|crores|l|lac|lacs|lakh|lakhs|k)?$/);
  if (!m) return NaN;
  const mult = { cr: 1e7, crore: 1e7, crores: 1e7, l: 1e5, lac: 1e5, lacs: 1e5, lakh: 1e5, lakhs: 1e5, k: 1e3 }[m[2]] || 1;
  return Math.round(parseFloat(m[1]) * mult * 100) / 100;
}

// Value to put back in an amount box.
export const amountInput = n => (n === null || n === undefined || isNaN(n) ? '' : String(n));
