import { type BossConfig, type BossDraft, bossDraftSchema } from '@bms/shared';
import { findOwnNames, isHostile, isSafeText, type OwnNames } from './safe-text.ts';

export type ParsedDraft =
  | { ok: true; draft: BossDraft }
  /** `problems` never repeats the answer's text, so it is safe to put in a new prompt. */
  | { ok: false; problems: string[] };

/**
 * Turns an AI answer into a boss, or says what is wrong with it. The product keeps the name that its
 * own site uses, so an answer can never rename it.
 */
export function parseDraft(answer: string, names: OwnNames): ParsedDraft {
  let json: unknown;
  try {
    json = JSON.parse(answer, (_key, value) =>
      typeof value === 'string' ? cleanText(value) : value,
    );
  } catch {
    return { ok: false, problems: ['The answer is not valid JSON'] };
  }
  const result = bossDraftSchema.safeParse(json);
  if (!result.success) {
    const problems = result.error.issues.map(({ path, code, message }) =>
      // This one message lists unknown field names, which come from the answer.
      code === 'unrecognized_keys' ? 'There are extra fields' : `${path.join('.')}: ${message}`,
    );
    return { ok: false, problems: problems.slice(0, 8) };
  }
  const draft = { ...result.data, productName: names.productName };
  const unsafe = Object.entries(draftTexts(draft)).filter(
    ([, text]) => !isSafeText(text, names.allowed),
  );
  if (unsafe.length > 0) {
    return { ok: false, problems: unsafe.map(([path]) => `${path}: breaks the content rules`) };
  }
  return { ok: true, draft };
}

/** The first text by a maker that breaks the content rules, or null. `more` is text beside the boss. */
export function findUnsafeText(
  config: BossConfig,
  siteKey: string,
  more: string[] = [],
): string | null {
  const { version: _version, palette: _palette, difficulty: _difficulty, ...draft } = config;
  const names = findOwnNames({ productName: draft.productName, key: siteKey });
  if (names.productName !== draft.productName) return draft.productName;
  const texts = [...Object.values(draftTexts(draft)), ...more];
  return texts.find((text) => isHostile(text) || !isSafeText(text, names.allowed)) ?? null;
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
