import { z } from 'zod';

/** Maximum lengths, in UTF-16 units, for every piece of text a boss can show. */
export const TEXT_LIMITS = {
  productName: 32,
  bossName: 24,
  bossTitle: 48,
  attackLabel: 20,
  line: 80,
} as const;

/** How many taunts a boss has. */
export const TAUNT_COUNT = { min: 3, max: 6 } as const;

/** Characters that count as letters or symbols but show nothing. */
const BLANK_LETTERS = /[\u115f\u1160\u2800\u3164\uffa0]/;

/**
 * Single-line plain text. Rejects control, zero-width and text-direction characters.
 * This is not HTML-safe: whoever renders it must still escape it. Clean AI text before validating
 * it, because one bad character fails the whole boss.
 */
export const plainText = (max: number) =>
  z
    .string()
    .trim()
    .min(1, 'Write something here')
    .max(max)
    .regex(/^[^\p{C}\p{Zl}\p{Zp}]*$/u, 'Contains invisible or control characters')
    .refine((text) => !BLANK_LETTERS.test(text), 'Contains blank characters')
    .refine((text) => !/\p{M}{4}/u.test(text), 'Contains too many stacked accents');
