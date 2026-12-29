import { z } from 'zod';
import { plainText } from './text.ts';

export const PRIZE_LABEL_MAX = 60;

/** What a maker gives to winners. `label` is public, `code` only leaves after a verified win. */
export const prizeSchema = z.strictObject({
  label: plainText(PRIZE_LABEL_MAX),
  code: z
    .string()
    .trim()
    .min(1, 'Write a code here')
    .max(64)
    .regex(/^[\x21-\x7e]+$/, 'Use letters, numbers and signs, without spaces')
    // Mail apps turn these into links, and the email comes from us.
    .refine((code) => !/\/|\w\.[a-z]{2}/i.test(code), 'Write only the code, not a link'),
});
export type Prize = z.infer<typeof prizeSchema>;

/** GET, PUT and DELETE /api/my/games/:slug/prize response, for the maker of the game only. */
export const myPrizeSchema = z.object({
  prize: prizeSchema.nullable(),
  /** People who won and proved their email. */
  winners: z.int().min(0),
  /** Those of them who also agreed to get news. Only they are in the list of emails. */
  subscribers: z.int().min(0),
});
export type MyPrize = z.infer<typeof myPrizeSchema>;

/**
 * POST /api/prizes/claims request. The server sends a link to the address, and only that link
 * leads to the code. `playId` comes from the receipt of the win.
 */
export const claimPrizeSchema = z.strictObject({
  playId: z.uuid(),
  /** It must start with a letter or number, so that a spreadsheet never reads it as a formula. */
  email: z
    .string()
    .trim()
    .toLowerCase()
    .max(254)
    .pipe(z.email().regex(/^[a-z0-9]/)),
});
export type ClaimPrize = z.infer<typeof claimPrizeSchema>;

/** POST /api/prizes/unlock and /api/prizes/news request, with the token from the email. */
export const prizeTokenSchema = z.strictObject({ token: z.string().regex(/^[0-9a-f]{64}$/) });

/** POST /api/prizes/unlock response. The only answer to a player that holds the code. */
export const unlockedPrizeSchema = z.object({
  productName: z.string(),
  siteUrl: z.url({ protocol: /^https?$/ }),
  label: z.string(),
  code: z.string(),
  /** Whether they agreed to get news from the maker. Only `/api/prizes/news` turns it on. */
  getsNews: z.boolean(),
  /** Where they stop the news or delete their data, without an account. */
  dataUrl: z.url(),
});
export type UnlockedPrize = z.infer<typeof unlockedPrizeSchema>;
