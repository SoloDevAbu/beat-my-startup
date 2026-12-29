import type { BossDraft } from '@bms/shared';
import { type AskOptions, askAi } from '../ask.ts';
import type { SiteFacts } from '../site/facts.ts';
import { parseDraft } from './draft.ts';
import { fallbackDraft, isSensitive } from './fallback.ts';
import { buildUserPrompt, DRAFT_JSON_SCHEMA, SYSTEM_PROMPT } from './prompt.ts';
import { findOwnNames } from './safe-text.ts';

export interface GeneratedDraft {
  draft: BossDraft;
  source: 'ai' | 'fallback';
}

/** The AI designs the boss. When it cannot, there is pre-written content. */
export async function generateDraft(
  facts: SiteFacts,
  options: AskOptions,
): Promise<GeneratedDraft> {
  // A model could still joke about the wrong thing here, and that would hurt.
  if (isSensitive(facts)) return { draft: fallbackDraft(facts), source: 'fallback' };
  const names = findOwnNames(facts);
  const draft = await askAi(
    {
      siteKey: facts.key,
      system: SYSTEM_PROMPT,
      user: (problems) => buildUserPrompt(facts, problems),
      jsonSchema: DRAFT_JSON_SCHEMA,
      maxOutputTokens: 4_000,
      parse: (answer) => parseDraft(answer, names),
    },
    options,
  );
  return draft ? { draft, source: 'ai' } : { draft: fallbackDraft(facts), source: 'fallback' };
}
