import { MERGE_SET_IDS, mergeConfigSchema } from '@bms/shared';
import { loadMergeSet } from '@bms/shared/merge-sets';
import { expect, it } from 'vitest';
import { isSafeText } from '../boss/safe-text.ts';
import { sampleFacts } from '../testing.ts';
import { pickMergeSet, toMergeConfig } from './config.ts';

const site = (title: string) => ({
  ...sampleFacts,
  key: 'a.example',
  title,
  description: '',
  headings: [],
  text: '',
});

it.each([
  ['Make a song from any text with AI', 'music'],
  ['The AI video generator for busy teams', 'video'],
  ['Open your online store in a day', 'shop'],
  ['To-do lists for teams', 'tasks'],
  ['An AI assistant for lawyers', 'ai'],
  ['Notes that sync. On the App Store and the Play Store', 'tasks'],
  ['Fresh bread, every morning', 'general'],
  ['Help with suicide prevention, now with music', 'general'],
])('reads "%s" as %s', (title, set) => {
  expect(pickMergeSet(site(title))).toBe(set);
});

it('believes the category more than the website, when it knows it', () => {
  const facts = site('To-do lists for teams');
  expect(pickMergeSet(facts, 'Music')).toBe('music');
  expect(pickMergeSet(facts, 'AI')).toBe('ai');
  expect(pickMergeSet(facts, 'E-commerce')).toBe('shop');
  expect(pickMergeSet(facts, 'Something new')).toBe('tasks');
});

it.each(MERGE_SET_IDS)('makes a complete and polite game with the set %s', async (id) => {
  const config = toMergeConfig(site('Anything'), await loadMergeSet(id));
  expect(mergeConfigSchema.parse(config)).toEqual(config);
  for (const text of [...config.names, config.introLine, config.winLine, config.loseLine]) {
    expect(isSafeText(text)).toBe(true);
  }
});
