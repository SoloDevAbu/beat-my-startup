import { expect, it } from 'vitest';
import { DEMO_MERGES } from './demo-merges.ts';
import { MERGE_SET_IDS, mergeConfigSchema } from './merge.ts';
import { mergeSetSchema } from './merge-art.ts';
import { loadMergeSet } from './merge-sets.ts';

it.each(MERGE_SET_IDS)('has a valid file for the set %s', async (id) => {
  const set = mergeSetSchema.parse(await loadMergeSet(id));
  expect(set.id).toBe(id);
  const names = set.items.map(({ name }) => name);
  expect(new Set(names).size).toBe(names.length);
});

it.each(Object.entries(DEMO_MERGES))('has a valid demo game for %s', (id, { config }) => {
  expect(mergeConfigSchema.parse(config).set).toBe(id);
});
