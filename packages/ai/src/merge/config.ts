import { type MergeConfig, type MergeSet, type MergeSetId, mergeSetIdSchema } from '@bms/shared';
import { findTopic, isSensitive, topicParts } from '../boss/fallback.ts';
import { findOwnNames } from '../boss/safe-text.ts';
import type { SiteFacts } from '../site/facts.ts';
import { MERGE_TOPICS } from './topics.ts';

/** Enough for one word of a category to decide. */
const CATEGORY_WEIGHT = 3;

/** "AI video" says more about a startup than "video". */
const countWords = (keyword: string) => keyword.split(/[\s-]+/).length;

/** The pictures that fit a startup: by its category when we know it, or else by its website. */
export function pickMergeSet(facts: SiteFacts, category?: string): MergeSetId {
  if (isSensitive(facts)) return 'general';
  return (
    setOfCategory(category) ??
    findTopic(MERGE_TOPICS, topicParts(facts), countWords)?.set ??
    'general'
  );
}

/** The set that belongs to a category for certain, or by its words. Null when nothing fits. */
export function setOfCategory(category = ''): MergeSetId | null {
  // "UI Kits" and "ui-kits" are the same category.
  const slug = category
    .toLowerCase()
    .match(/[a-z0-9]+/g)
    ?.join('-');
  const known = mergeSetIdSchema.safeParse(slug);
  if (known.success) return known.data;
  return findTopic(MERGE_TOPICS, [[category, CATEGORY_WEIGHT]], countWords)?.set ?? null;
}

/** A complete game with the names and jokes of the set. The maker can change all of it. */
export function toMergeConfig(facts: SiteFacts, set: MergeSet): MergeConfig {
  return {
    kind: 'merge',
    version: 1,
    productName: findOwnNames(facts).productName,
    set: set.id,
    names: set.items.map(({ name }) => name),
    introLine: set.introLine,
    winLine: set.winLine,
    loseLine: set.loseLine,
    palette: facts.palette,
    arena: set.arena,
    song: set.song,
    difficulty: 'normal',
  };
}
