import { expect, it } from 'vitest';
import { DEMO_MERGES } from './demo-merges.ts';
import { gameConfigSchema, gameWords, isMerge } from './game-config.ts';
import { mergeMovesSchema } from './merge.ts';
import { sampleBoss } from './testing.ts';

const merge = DEMO_MERGES.productivity.config;

it('reads both kinds of games, and nothing in between', () => {
  expect(isMerge(gameConfigSchema.parse(merge))).toBe(true);
  expect(isMerge(gameConfigSchema.parse(sampleBoss))).toBe(false);
  expect(gameConfigSchema.safeParse({ ...sampleBoss, kind: 'merge' }).success).toBe(false);
  expect(gameConfigSchema.safeParse({ ...merge, bossName: 'X' }).success).toBe(false);
  expect(gameConfigSchema.safeParse({ ...merge, names: merge.names.slice(1) }).success).toBe(false);
});

it('finds words for both kinds', () => {
  expect(gameWords(merge)).toMatchObject({
    name: 'Duedoodle Merge',
    subtitle: 'From Sticky note to Inbox Zero',
    question: 'Can you make Inbox Zero?',
  });
  expect(gameWords(sampleBoss)).toMatchObject({
    name: 'The Deadline',
    where: 'against The Deadline',
    winLine: sampleBoss.defeatLine,
  });
});

it('refuses moves that no game can have', () => {
  expect(mergeMovesSchema.safeParse([[1, 180]]).success).toBe(true);
  for (const bad of [[[0, 180]], [[1, -1]], [[1, 1.5]], [[20_000, 1]], [[1]], [[1, 2, 3]]]) {
    expect(mergeMovesSchema.safeParse(bad).success).toBe(false);
  }
  expect(mergeMovesSchema.safeParse(Array(541).fill([1, 1])).success).toBe(false);
});
