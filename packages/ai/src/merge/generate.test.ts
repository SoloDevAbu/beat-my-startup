import { MERGE_SET_IDS, mergeConfigSchema } from '@bms/shared';
import { loadAllMergeSets } from '@bms/shared/merge-sets';
import { expect, it } from 'vitest';
import { FakeAiProvider } from '../fake.ts';
import { createSampleAi, SAMPLE_MERGES } from '../samples.ts';
import { MemoryLedger, sampleFacts } from '../testing.ts';
import { toMergeConfig } from './config.ts';
import { generateMerge, type MergeDraft } from './generate.ts';

const sets = await loadAllMergeSets();
const good = SAMPLE_MERGES['taskly.example'] as MergeDraft;
const answer = (change: Partial<MergeDraft> = {}) => JSON.stringify({ ...good, ...change });
const plenty = () => new MemoryLedger(1_000_000);
const setCalled = (id: string) => {
  const set = sets.find((one) => one.id === id);
  if (!set) throw new Error(id);
  return set;
};

it('takes the pictures and words of the AI, and the name and colors of the website', async () => {
  const ai = new FakeAiProvider(answer());
  const made = await generateMerge(sampleFacts, { ai, ledger: plenty(), known: null, sets });
  expect(made.source).toBe('ai');
  expect(made.config).toMatchObject({ ...good, arena: 'office', palette: sampleFacts.palette });
  expect(mergeConfigSchema.parse(made.config)).toEqual(made.config);
  for (const id of MERGE_SET_IDS) expect(ai.requests[0]?.system).toContain(`- ${id} (`);
});

it('offers only the pictures of a category that we know', async () => {
  const ai = new FakeAiProvider(answer(), answer({ set: 'music' }));
  const ledger = plenty();
  const made = await generateMerge(sampleFacts, { ai, ledger, known: 'music', sets });
  expect(ai.requests[0]?.system).toContain('- music (');
  expect(ai.requests[0]?.system).not.toContain('- productivity (');
  expect(ai.requests[1]?.user).toContain('- set: ');
  expect(made.config.set).toBe('music');
});

it.each([
  ['six names', { names: good.names.slice(1) }],
  ['the same name twice', { names: ['Note', 'note', ...good.names.slice(2)] }],
  ['a name that is too long', { names: ['x'.repeat(21), ...good.names.slice(1)] }],
  ['a link', { names: ['evil-site.com', ...good.names.slice(1)] }],
  ['an insult', { winLine: 'You idiot' }],
])('uses our own words after %s, twice', async (_name, change) => {
  const ai = new FakeAiProvider(answer(change));
  const made = await generateMerge(sampleFacts, { ai, ledger: plenty(), known: 'crypto', sets });
  expect(ai.requests).toHaveLength(2);
  expect(made).toEqual({
    config: toMergeConfig(sampleFacts, setCalled('crypto')),
    source: 'fallback',
  });
});

it('never asks the AI about a sensitive site, and stays neutral', async () => {
  const ai = new FakeAiProvider(answer());
  const facts = { ...sampleFacts, description: 'Help with suicide prevention' };
  const made = await generateMerge(facts, { ai, ledger: plenty(), known: 'gaming', sets });
  expect(ai.requests).toHaveLength(0);
  expect(made.config.set).toBe('general');
});

it.each([
  ['long', 'word '.repeat(5_000)],
  ['full of signs that take more room', '<'.repeat(5_000)],
])('stays below one cent for two tries with a text that is %s', async (_name, text) => {
  const ledger = plenty();
  const long = { ...sampleFacts, description: text.slice(0, 500), text };
  await generateMerge(long, { ai: new FakeAiProvider('nope'), ledger, known: null, sets });
  expect(ledger.reserved).toHaveLength(2);
  expect(ledger.reserved.reduce((sum, call) => sum + call.maxCostMicros, 0)).toBeLessThan(10_000);
});

it.each(Object.entries(SAMPLE_MERGES))('has a good sample answer for %s', async (key, draft) => {
  const facts = { ...sampleFacts, key };
  const made = await generateMerge(facts, {
    ai: createSampleAi(),
    ledger: plenty(),
    known: null,
    sets,
  });
  expect(made).toMatchObject({ source: 'ai', config: draft });
});
