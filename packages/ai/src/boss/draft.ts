import { type BossDraft, bossDraftSchema } from '@bms/shared';
import type { z } from 'zod';
import type { Parsed } from '../ask.ts';
import { isSafeText, type OwnNames } from './safe-text.ts';

/**
 * Turns an AI answer into a boss, or says what is wrong with it. The product keeps the name that its
 * own site uses, so an answer can never rename it.
 */
export function parseDraft(answer: string, names: OwnNames): Parsed<BossDraft> {
  const result = readAnswer(answer, bossDraftSchema);
  if (!result.ok) return result;
  const draft = { ...result.draft, productName: names.productName };
  return refuseUnsafe(draft, draftTexts(draft), names);
}

/** Reads the JSON of an answer and compares it with the schema. */
export function readAnswer<T>(answer: string, schema: z.ZodType<T>): Parsed<T> {
  let json: unknown;
  try {
    json = JSON.parse(answer, (_key, value) =>
      typeof value === 'string' ? cleanText(value) : value,
    );
  } catch {
    return { ok: false, problems: ['The answer is not valid JSON'] };
  }
  const result = schema.safeParse(json);
  if (!result.success) {
    const problems = result.error.issues.map(({ path, code, message }) =>
      // This one message lists unknown field names, which come from the answer.
      code === 'unrecognized_keys' ? 'There are extra fields' : `${path.join('.')}: ${message}`,
    );
    return { ok: false, problems: problems.slice(0, 8) };
  }
  return { ok: true, draft: result.data };
}

export function refuseUnsafe<T>(
  draft: T,
  texts: Record<string, string>,
  { allowed }: OwnNames,
): Parsed<T> {
  const unsafe = Object.entries(texts).filter(([, text]) => !isSafeText(text, allowed));
  if (unsafe.length > 0) {
    return { ok: false, problems: unsafe.map(([path]) => `${path}: breaks the content rules`) };
  }
  return { ok: true, draft };
}

/** Every text a player can see, by its place in the draft. */
export function draftTexts(draft: BossDraft): Record<string, string> {
  const { body: _body, arena: _arena, prop: _prop, attacks, taunts, ...texts } = draft;
  return {
    ...texts,
    ...Object.fromEntries(attacks.map(({ label }, i) => [`attacks.${i}.label`, label])),
    ...Object.fromEntries(taunts.map((taunt, i) => [`taunts.${i}`, taunt])),
  };
}

/** Removes the characters that `plainText` refuses, so that one stray character is no failure. */
function cleanText(text: string): string {
  return text
    .replace(/[\s\p{Zl}\p{Zp}]+/gu, ' ')
    .replace(/\p{C}/gu, '')
    .trim();
}
