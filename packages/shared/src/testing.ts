import type { BossConfig } from './boss.ts';

/** A complete boss for tests and local development. Import from `@bms/shared/testing`. */
export const sampleBoss: BossConfig = {
  version: 1,
  productName: 'Taskly',
  bossName: 'The Deadline',
  bossTitle: 'Keeper of overdue tasks',
  body: 'clock',
  arena: 'office',
  prop: 'paper',
  palette: { primary: '#e4572e', secondary: '#29335c', accent: '#f3a712' },
  difficulty: 'normal',
  attacks: [
    { id: 'aimed-shot', label: 'Overdue tasks' },
    { id: 'rain', label: 'Meeting invites' },
    { id: 'ring-burst', label: 'Reminder blast' },
    { id: 'laser-sweep', label: 'Red pen' },
  ],
  introLine: 'You said it would be done by Friday.',
  taunts: [
    'Which Friday, exactly?',
    'I moved your meeting. Closer.',
    'Your to-do list has a to-do list.',
  ],
  enrageLine: 'It is due TODAY!',
  defeatLine: 'Fine. Extension granted.',
  victoryLine: 'See you next sprint.',
};
