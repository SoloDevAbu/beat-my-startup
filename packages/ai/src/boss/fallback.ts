import type { BossDraft } from '@bms/shared';
import { type SiteFacts, siteDomain, siteHash } from '../site/facts.ts';
import {
  type FallbackTheme,
  GENERAL_THEMES,
  GENTLE_THEME,
  SENSITIVE,
  SENSITIVE_DOMAIN,
  THEMES,
} from './fallback-content.ts';
import { findOwnNames } from './safe-text.ts';

/** A pre-written boss that fits the site's topic. The same site always gets the same boss. */
export function fallbackDraft(facts: SiteFacts): BossDraft {
  const theme = pickTheme(facts);
  const boss = theme.bosses[siteHash(facts.key, 'boss') % 2 === 0 ? 0 : 1];
  const skipped = siteHash(facts.key, 'attack') % theme.attacks.length;
  const { productName: name } = findOwnNames(facts);
  return {
    productName: name,
    bossName: boss.name,
    bossTitle: boss.title,
    body: boss.body,
    arena: theme.arena,
    prop: theme.prop,
    attacks: theme.attacks.filter((_, i) => i !== skipped).map(([id, label]) => ({ id, label })),
    introLine: boss.intro.replace('{name}', () => name),
    taunts: theme.taunts,
    enrageLine: boss.enrage,
    defeatLine: boss.defeat,
    victoryLine: boss.victory,
  };
}

/** Some visitors of these sites are in a hard place, so no jokes about their topic. */
export const isSensitive = (facts: SiteFacts): boolean =>
  SENSITIVE_DOMAIN.test(siteDomain(facts.key)) ||
  SENSITIVE.test(facts.productName) ||
  topicParts(facts).some(([text, weight]) => weight > 1 && SENSITIVE.test(text));

export type TopicPart = [text: string, weight: number];

/** Words near the top of a page say more about it than words further down. */
export function topicParts(facts: SiteFacts): TopicPart[] {
  // The ending is left out: "bread.ai" is not about AI.
  const domainWords = siteDomain(facts.key).split('.').slice(0, -1).join(' ').replaceAll('-', ' ');
  return [
    [`${facts.title} ${facts.description}`, 5],
    [facts.headings.join(' '), 2],
    [facts.text, 1],
    [domainWords, 3],
  ];
}

function pickTheme(facts: SiteFacts): FallbackTheme {
  if (isSensitive(facts)) return GENTLE_THEME;

  const best = findTopic(THEMES, topicParts(facts));
  if (best) return best;
  const index = siteHash(facts.key, 'theme') % GENERAL_THEMES.length;
  return GENERAL_THEMES[index] as FallbackTheme;
}

/**
 * The topic whose keywords appear most, or null when hardly any do. `worth` can let some keywords
 * count more than others.
 */
export function findTopic<T extends { keywords: readonly string[] }>(
  topics: readonly T[],
  parts: readonly TopicPart[],
  worth: (keyword: string) => number = () => 1,
): T | null {
  let best: { topic: T; score: number } | null = null;
  for (const topic of topics) {
    const words = wordPattern(topic.keywords);
    let score = 0;
    for (const [text, weight] of parts) {
      // Counting each word once stops one repeated word from deciding everything.
      const found = new Set(text.match(words)?.map((word) => word.toLowerCase()));
      for (const word of found) score += worth(word) * weight;
    }
    if (score > (best?.score ?? 0)) best = { topic, score };
  }
  return best && best.score >= 3 ? best.topic : null;
}

/** Matches whole words and their plurals. A "*" at the end allows any ending. */
function wordPattern(keywords: readonly string[]): RegExp {
  // The longest first, or "email" would hide "email api".
  const longest = [...keywords].sort((a, b) => b.length - a.length);
  const words = longest.map((word) => (word.endsWith('*') ? word.slice(0, -1) : `${word}s?\\b`));
  return new RegExp(`\\b(?:${words.join('|')})`, 'gi');
}
