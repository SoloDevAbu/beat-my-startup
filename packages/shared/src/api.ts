import { z } from 'zod';
import { gameConfigSchema, gameKindSchema } from './game-config.ts';

// Requests are strict: unknown fields are an error. Responses drop unknown fields instead, so an
// open tab keeps working after a deploy. The server must parse what it sends, so that a field that
// is not listed here (such as a prize code) can never leave by accident.

export const ERROR_CODES = [
  'invalid-request',
  'not-signed-in',
  'forbidden',
  'not-found',
  'conflict',
  'rate-limited',
  'site-unreachable',
  'plan-required',
  'domain-not-verified',
  'internal',
] as const;

/** Every failed API call returns this body. `message` is safe to show to people. */
export const apiErrorSchema = z.object({
  error: z.object({ code: z.enum(ERROR_CODES), message: z.string() }),
});
export type ApiError = z.infer<typeof apiErrorSchema>;
export type ErrorCode = ApiError['error']['code'];

export const slugSchema = z.string().regex(/^[a-z0-9](?:[a-z0-9-]{0,46}[a-z0-9])?$/);

/** POST /api/games request. This checks the shape only; the fetcher does the safety checks. */
export const createGameSchema = z.strictObject({
  url: z.string().trim().min(4).max(2_048),
  kind: gameKindSchema.default('boss'),
  /** The kind of product in the words of a site that sent the maker here, such as "Music". */
  category: z.string().trim().max(60).optional(),
});
export type CreateGame = z.input<typeof createGameSchema>;

/**
 * POST /api/games response. The game is a private draft, so GET /api/games/:slug does not show it,
 * until its maker signs in and publishes. Whoever builds this also builds the maker's own preview.
 */
export const createdGameSchema = z.object({ slug: slugSchema });
export type CreatedGame = z.infer<typeof createdGameSchema>;

/** GET /api/games/:slug response: everything anyone may see about a game. */
export const publicGameSchema = z.object({
  slug: slugSchema,
  revision: z.int().min(1),
  config: gameConfigSchema,
  /** The product's website. */
  siteUrl: z.url({ protocol: /^https?$/ }),
  /** False means the "Unofficial" label, unlisted and noindex. */
  official: z.boolean(),
  sponsored: z.boolean(),
  showBranding: z.boolean(),
  /** Only says that a prize exists. The code itself never appears here. */
  hasPrize: z.boolean(),
  /** What winners get, such as "30% off". Null without a prize. */
  prizeLabel: z.string().nullable(),
  /** Whether winners are asked for their email. */
  collectsEmail: z.boolean(),
});
export type PublicGame = z.infer<typeof publicGameSchema>;
