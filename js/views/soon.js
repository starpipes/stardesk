// Placeholder pages for modules coming in later phases.
import { esc, icon } from '../ui.js';
import { pageHead } from '../components.js';

const INFO = {
  team: { tone: 't-teal', icon: 'team', phase: 2, text: 'Track the work you give your team. They don’t need the app: you update the status yourself.', points: ['Work for Arun, Divya, Rahul, Sneha and others, with start and due dates', 'Filter by person, category, status, due date and priority', 'On the due date a follow-up appears in My tasks automatically'] },
  calendar: { tone: 't-violet', icon: 'calendar', phase: 2, text: 'A colourful month view you can read at a glance.', points: ['Colour key: visits, meetings, tasks, reminders and holidays', 'Your company holiday list', 'Tap any day to see its plan'] },
  points: { tone: 't-blue', icon: 'chat', phase: 3, text: 'Keep discussion points for each person you choose.', points: ['People grouped as Management, Auditors and Team', 'Open points and the next one to raise, per person', 'Meeting mode to go through points one by one'] },
  facilities: { tone: 't-rose', icon: 'bank', phase: 4, text: 'All bank facilities in one place.', points: ['LC, CC and other facilities with granted date and amount', 'Sanction letters attached and easy to find', 'Annual renewal dates with reminders'] },
  loans: { tone: 't-amber', icon: 'trend', phase: 4, text: 'Term loans with balances.', points: ['Each term loan with outstanding as on date', 'EMI dates with reminders'] },
  claims: { tone: 't-teal', icon: 'receipt', phase: 5, text: 'Branch visits and your monthly TE-01 travel claim.', points: ['Log visits as you go', 'Month-end claim with the fixed round-trip rates', 'Print or export to Excel'] }
};

export function render(ctx) {
  const I = INFO[ctx.route];
  return `
  ${pageHead({ title: ctx.info.label, sub: `Coming in phase ${I.phase}` })}
  <div class="page soonp">
    <div class="soon-card">
      <div class="tile ${I.tone}">${icon(I.icon)}</div>
      <h2>${esc(ctx.info.label)}</h2>
      <span class="ph">Phase ${I.phase}</span>
      <p>${esc(I.text)}</p>
      <ul>${I.points.map(p => `<li>${icon('check')}<span>${esc(p)}</span></li>`).join('')}</ul>
    </div>
  </div>`;
}
