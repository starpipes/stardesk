// The company's 2027 holiday list, added once. Each keeps its tag from the list as a note:
// All, Kerala or Thrissur. Ids come from the date and name, so the phone and the laptop share
// them, and a holiday you delete is not added back.
import * as store from './store.js';

const LIST_2027 = [
  ['2027-01-26', 'Republic Day', 'All'],
  ['2027-03-06', 'Maha Shivaratri', 'Kerala'],
  ['2027-03-10', 'Eid Ul Fitr', 'Kerala'],
  ['2027-03-26', 'Good Friday', 'Kerala'],
  ['2027-04-15', 'Vishu', 'Kerala'],
  ['2027-04-17', 'Thrissur Pooram', 'Thrissur'],
  ['2027-05-01', 'May Day', 'All'],
  ['2027-05-17', 'Eid Ul Adha', 'Kerala'],
  ['2027-09-11', '1st Onam', 'Kerala'],
  ['2027-09-13', '3rd Onam', 'Kerala'],
  ['2027-10-02', 'Gandhi Jayanthi', 'All'],
  ['2027-10-09', 'Mahanavami / Vijayadashami', 'All'],
  ['2027-12-25', 'Christmas', 'Kerala']
];
const idOf = (date, name) => store.stableId('401da700', `${date}|${name.toLowerCase()}`);

export function seedHolidays() {
  const have = new Set(store.list('holiday').map(h => `${h.date}|${(h.name || '').trim().toLowerCase()}`));
  let last = null, added = 0;
  for (const [date, name, note] of LIST_2027) {
    const id = idOf(date, name);
    if (store.has(id) || have.has(`${date}|${name.toLowerCase()}`)) continue;
    last = store.create('holiday', { date, name, note }, { id, silent: true });
    added++;
  }
  // one redraw (and one save to the cloud) for the lot
  if (last) store.update(last.id, {});
  return added;
}

// Colour for a holiday's tag: All, Kerala, Thrissur (TCR) or anything else.
export function tagClass(note) {
  const n = String(note || '').trim().toLowerCase();
  if (n === 'all') return 'all';
  if (n === 'kerala') return 'k';
  if (n === 'thrissur' || n === 'tcr') return 't';
  return '';
}
