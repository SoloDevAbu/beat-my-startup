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

/** Words near the top of a page say more about it than words further down. */
function topicParts(facts: SiteFacts): [text: string, weight: number][] {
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

  const parts = topicParts(facts);
  let best: { theme: FallbackTheme; score: number } | null = null;
  for (const theme of THEMES) {
    const words = wordPattern(theme.keywords);
    let score = 0;
    for (const [text, weight] of parts) {
      // Counting each word once stops one repeated word from deciding everything.
      const found = new Set(text.match(words)?.map((word) => word.toLowerCase()));
      score += found.size * weight;
    }
    if (score > (best?.score ?? 0)) best = { theme, score };
  }
  if (best && best.score >= 3) return best.theme;
  const index = siteHash(facts.key, 'theme') % GENERAL_THEMES.length;
  return GENERAL_THEMES[index] as FallbackTheme;
}

/** Matches whole words and their plurals. A "*" at the end allows any ending. */
function wordPattern(keywords: string[]): RegExp {
  const words = keywords.map((word) => (word.endsWith('*') ? word.slice(0, -1) : `${word}s?\\b`));
  return new RegExp(`\\b(?:${words.join('|')})`, 'gi');
}
