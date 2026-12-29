import { expect, it } from 'vitest';
import { FakeAiProvider } from './index.ts';

const request = { model: 'm', system: 'abcd', user: 'efgh', jsonSchema: {}, maxOutputTokens: 100 };

it('answers in order, repeats the last answer and remembers requests', async () => {
  const ai = new FakeAiProvider('first', new Error('down'), 'last');
  expect((await ai.generate(request)).text).toBe('first');
  await expect(ai.generate(request)).rejects.toThrow('down');
  expect((await ai.generate(request)).text).toBe('last');
  expect((await ai.generate(request)).text).toBe('last');
  expect(ai.requests).toHaveLength(4);
});

it('respects cancellation', async () => {
  const ai = new FakeAiProvider('x');
  await expect(ai.generate({ ...request, signal: AbortSignal.abort() })).rejects.toThrow();
});
