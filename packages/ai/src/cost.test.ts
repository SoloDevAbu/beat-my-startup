import { expect, it } from 'vitest';
import { costMicros } from './cost.ts';

it('uses the published Haiku prices and rounds up', () => {
  const haiku = (inputTokens: number, outputTokens: number) =>
    costMicros('claude-haiku-5-5', { inputTokens, outputTokens });
  expect(haiku(1_000_000 / 10, 0)).toBe(10_000);
  expect(haiku(0, 1_000_000)).toBe(500_000);
  expect(haiku(1, 0)).toBe(1);
  // Prompts above 100,000 tokens cost five times more.
  expect(haiku(200_000, 1_000)).toBe(102_500);
});

it('refuses a model without a price', () => {
  expect(() => costMicros('new-model', { inputTokens: 1, outputTokens: 1 })).toThrow();
});
