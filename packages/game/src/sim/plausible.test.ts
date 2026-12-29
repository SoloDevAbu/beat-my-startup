import { isPlausible } from '@bms/core';
import { DIFFICULTIES } from '@bms/shared';
import { sampleBoss } from '@bms/shared/testing';
import { expect, it } from 'vitest';
import { SKILLS } from '../bots/bot.ts';
import { simulate } from '../bots/simulate.ts';
import { createFight, fightStats, stepFight } from './fight.ts';

// The server refuses results that this game cannot produce. These tests fail when a balance change
// makes honest results look impossible. Then widen the limits in packages/core/src/score.ts.

it.each(DIFFICULTIES)(
  'the server believes simulated players on %s',
  (difficulty) => {
    for (const skill of Object.values(SKILLS)) {
      for (let seed = 1; seed <= 5; seed++) {
        const {
          hitsBy: _h,
          attacksSeen: _a,
          ...stats
        } = simulate({ ...sampleBoss, difficulty }, seed, skill);
        expect(isPlausible(stats, stats.durationMs), JSON.stringify(stats)).toBe(true);
      }
    }
    // Fifteen whole fights can take over 5 seconds, Vitest's limit, on a busy CI runner.
  },
  30_000,
);

it.each(DIFFICULTIES)('the server believes a perfect player on %s', (difficulty) => {
  const fight = createFight({ ...sampleBoss, difficulty }, 1);
  while (fight.phase !== 'over') {
    // Always under the boss, with triple fire that never ends, and never hurt.
    fight.player.counter = 1;
    fight.player.x = fight.boss.x;
    fight.player.hurt = 1;
    stepFight(fight, { moveX: 0, moveY: 0, dash: false });
  }
  const stats = fightStats(fight);
  expect(stats.outcome).toBe('win');
  expect(isPlausible(stats, stats.durationMs), JSON.stringify(stats)).toBe(true);
});
