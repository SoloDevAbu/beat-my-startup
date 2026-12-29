import type { PlayStats } from '@bms/shared';
import { expect, it } from 'vitest';
import { isPlausible, scoreOf } from './score.ts';

const win: PlayStats = {
  outcome: 'win',
  durationMs: 40_000,
  bossDamagePermille: 1_000,
  stageReached: 3,
  hitsTaken: 1,
  dashes: 12,
};
const loss: PlayStats = { ...win, outcome: 'lose', bossDamagePermille: 640, hitsTaken: 3 };

it('ranks every win above every loss, and a quick clean win highest', () => {
  const worstWin = scoreOf({ ...win, durationMs: 600_000, hitsTaken: 100 });
  const bestLoss = scoreOf({ ...loss, bossDamagePermille: 999 });
  expect(worstWin).toBeGreaterThan(bestLoss);
  expect(scoreOf({ ...win, durationMs: 30_000 })).toBeGreaterThan(scoreOf(win));
  expect(scoreOf({ ...win, hitsTaken: 0 })).toBeGreaterThan(scoreOf(win));
  expect(scoreOf({ ...loss, bossDamagePermille: 641 })).toBeGreaterThan(scoreOf(loss));
  expect(Number.isInteger(scoreOf({ ...win, durationMs: 33_333 }))).toBe(true);
});

it('accepts normal results, also when the session was fetched long before the fight', () => {
  expect(isPlausible(win, 41_000)).toBe(true);
  expect(isPlausible(win, 600_000)).toBe(true);
  expect(isPlausible(loss, 41_000)).toBe(true);
  // Losing at once is allowed.
  expect(
    isPlausible({ ...loss, durationMs: 2_500, bossDamagePermille: 90, dashes: 1 }, 3_000),
  ).toBe(true);
});

it.each([
  ['a fight longer than the time since it started', win, 20_000],
  ['a win in no time', { ...win, durationMs: 9_000, dashes: 0 }, 60_000],
  ['damage faster than the weapon', { ...loss, durationMs: 4_000, dashes: 0 }, 60_000],
  ['a win after more hits than there are hearts', { ...win, hitsTaken: 5 }, 60_000],
  ['dashing without a pause', { ...win, dashes: 60 }, 60_000],
  ['a fight past the time limit', { ...win, durationMs: 120_000 }, 200_000],
] as const)('refuses %s', (_name, stats, elapsed) => {
  expect(isPlausible(stats, elapsed)).toBe(false);
});
