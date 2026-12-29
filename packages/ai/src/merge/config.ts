import type { MergeConfig, MergeSet, MergeSetId } from '@bms/shared';
import { findTopic, isSensitive, type TopicPart, topicParts } from '../boss/fallback.ts';
import { findOwnNames } from '../boss/safe-text.ts';
import type { SiteFacts } from '../site/facts.ts';
import { MERGE_TOPICS } from './topics.ts';

/** Enough for one word of a category to decide. */
const CATEGORY_WEIGHT = 3;

/** The pictures that fit a startup: by its category when we know it, or else by its website. */
export function pickMergeSet(facts: SiteFacts, category?: string): MergeSetId {
  if (isSensitive(facts)) return 'general';
  const sources: TopicPart[][] = [[[category ?? '', CATEGORY_WEIGHT]], topicParts(facts)];
  for (const parts of sources) {
    const topic = findTopic(MERGE_TOPICS, parts);
    if (topic) return topic.set;
  }
  return 'general';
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
