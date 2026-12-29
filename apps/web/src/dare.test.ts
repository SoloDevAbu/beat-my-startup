import { expect, it } from 'vitest';
import { compareScores } from './dare.ts';

it('says who won a dare', () => {
  const dare = { slug: 'boss', name: 'Ada', score: 1_000 };
  expect(compareScores(1_001, dare)).toBe('You beat Ada, who has 1,000!');
  expect(compareScores(1_000, dare)).toBe('Exactly as many as Ada.');
  expect(compareScores(999, dare)).toBe('1 point behind Ada.');
  expect(compareScores(0, { ...dare, name: null })).toBe('1,000 points behind your friend.');
});
