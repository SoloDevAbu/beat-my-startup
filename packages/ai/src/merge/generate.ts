import {
  MERGE_LEVELS,
  MERGE_NAME_MAX,
  type MergeConfig,
  type MergeSet,
  type MergeSetId,
  mergeSetIdSchema,
  plainText,
  TEXT_LIMITS,
} from '@bms/shared';
import { z } from 'zod';
import { type AskOptions, askAi, type Parsed } from '../ask.ts';
import { readAnswer, refuseUnsafe } from '../boss/draft.ts';
import { isSensitive } from '../boss/fallback.ts';
import { askAbout } from '../boss/prompt.ts';
import { findOwnNames, type OwnNames } from '../boss/safe-text.ts';
import type { SiteFacts } from '../site/facts.ts';
import { pickMergeSet, toMergeConfig } from './config.ts';
import { mergeSystemPrompt } from './prompt.ts';

const line = plainText(TEXT_LIMITS.line);

const mergeDraftSchema = z.strictObject({
  set: mergeSetIdSchema,
  names: z
    .array(plainText(MERGE_NAME_MAX))
    .length(MERGE_LEVELS)
    .refine((names) => new Set(names.map((name) => name.toLowerCase())).size === names.length, {
      message: 'Every name must be different',
    }),
  introLine: line,
  winLine: line,
  loseLine: line,
});
export type MergeDraft = z.infer<typeof mergeDraftSchema>;

const JSON_SCHEMA = z.toJSONSchema(mergeDraftSchema) as Record<string, unknown>;

interface MergeOptions extends AskOptions {
  /** The set of the category that the product is listed under, if we know it. */
  known: MergeSetId | null;
  /** Every set there is. The AI chooses from them when `known` is null. */
  sets: readonly MergeSet[];
}

/**
 * The AI picks the pictures, unless the category did, and writes the names and jokes. When it cannot,
 * our own words of the set are used. They fit the kind of product, but not this very one.
 */
export async function generateMerge(
  facts: SiteFacts,
  { known, sets, ...options }: MergeOptions,
): Promise<{ config: MergeConfig; source: 'ai' | 'fallback' }> {
  const find = (id: MergeSetId) => {
    const set = sets.find((one) => one.id === id);
    if (!set) throw new Error(`The set ${id} is missing`);
    return set;
  };
  const fallback = () => ({
    config: toMergeConfig(facts, find(pickMergeSet(facts, known ?? undefined))),
    source: 'fallback' as const,
  });
  // A model could still joke about the wrong thing here, and that would hurt.
  if (isSensitive(facts)) return fallback();

  const offered = known ? [find(known)] : sets;
  const own = findOwnNames(facts);
  const draft = await askAi<MergeDraft>(
    {
      siteKey: facts.key,
      system: mergeSystemPrompt(offered),
      user: (problems) => askAbout(facts, 'Write the words for this product.', problems),
      jsonSchema: JSON_SCHEMA,
      parse: (answer) => parseMergeDraft(answer, offered, own),
    },
    options,
  );
  if (!draft) return fallback();
  return { config: { ...toMergeConfig(facts, find(draft.set)), ...draft }, source: 'ai' };
}

function parseMergeDraft(
  answer: string,
  offered: readonly MergeSet[],
  own: OwnNames,
): Parsed<MergeDraft> {
  const result = readAnswer(answer, mergeDraftSchema);
  if (!result.ok) return result;
  const { set, names, ...lines } = result.draft;
  if (!offered.some(({ id }) => id === set)) {
    return { ok: false, problems: ['set: is not in the list'] };
  }
  const texts = { ...lines, ...Object.fromEntries(names.map((name, i) => [`names.${i}`, name])) };
  return refuseUnsafe(result.draft, texts, own);
}
