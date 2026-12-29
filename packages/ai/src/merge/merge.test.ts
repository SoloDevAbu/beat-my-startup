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
  ['Video hosting for busy teams', 'video'],
  ['Open your online store in a day', 'e-commerce'],
  ['To-do lists for teams', 'productivity'],
  ['An AI assistant for lawyers', 'ai'],
  ['Notes that sync. On the App Store and the Play Store', 'productivity'],
  ['The AI video generator that makes films from text', 'ai-video'],
  ['A Chrome extension that hides cookie banners', 'chrome-extensions'],
  ['Newsletters people open', 'newsletter'],
  ['Send email campaigns your customers read', 'email-marketing'],
  ['Track your crypto portfolio', 'crypto'],
  ['Learn Spanish in five minutes a day. Courses for everyone', 'education'],
  ['Framer templates for startups', 'framer-templates'],
  ['Get more backlinks and rank higher on Google', 'seo'],
  ['AI agents that answer your support tickets', 'ai-agents'],
  ['An applicant tracking system for hiring teams', 'hiring'],
  ['Email API for developers', 'email'],
  ['Investigate every noise in your car', 'general'],
  ['Fresh bread, every morning', 'general'],
  ['Help with suicide prevention, now with music', 'general'],
])('reads "%s" as %s', (title, set) => {
  expect(pickMergeSet(site(title))).toBe(set);
});

it('believes the category more than the website, when it knows it', () => {
  const facts = site('To-do lists for teams');
  expect(pickMergeSet(facts, 'Music')).toBe('music');
  expect(pickMergeSet(facts, 'AI')).toBe('ai');
  expect(pickMergeSet(facts, 'E-commerce')).toBe('e-commerce');
  // The names Launch Nest shows, and the slugs behind them.
  expect(pickMergeSet(facts, 'AI Agents')).toBe('ai-agents');
  expect(pickMergeSet(facts, 'link-in-bio')).toBe('link-in-bio');
  expect(pickMergeSet(facts, 'UI kits ')).toBe('ui-kits');
  expect(pickMergeSet(facts, 'Something new')).toBe('productivity');
});

it.each(MERGE_SET_IDS)('makes a complete and polite game with the set %s', async (id) => {
  const config = toMergeConfig(site('Anything'), await loadMergeSet(id));
  expect(mergeConfigSchema.parse(config)).toEqual(config);
  for (const text of [...config.names, config.introLine, config.winLine, config.loseLine]) {
    expect(isSafeText(text)).toBe(true);
  }
});
