import { z } from 'zod';
import { slugSchema } from './api.ts';
import { gameConfigSchema } from './game-config.ts';
import { planIdSchema } from './plans.ts';

/** GET /api/me response. */
export const meSchema = z.object({
  user: z.object({ email: z.email(), name: z.string() }).nullable(),
  /** False until Google keys are set, so the page hides a button that cannot work. */
  googleSignIn: z.boolean(),
});
export type Me = z.infer<typeof meSchema>;

/** `hidden` means an admin took it down. Only an admin can bring it back. */
export const gameStatusSchema = z.enum(['draft', 'published', 'hidden']);

const countsSchema = z.object({ plays: z.int(), wins: z.int(), shares: z.int() });

/** GET /api/my/games/:slug/stats response. */
export const gameStatsSchema = z.object({
  total: countsSchema,
  /** The last 30 days that had a play or a share, newest first. Null without the full stats. */
  days: z.array(countsSchema.extend({ day: z.string() })).nullable(),
});
export type GameStats = z.infer<typeof gameStatsSchema>;

/** GET /api/my/games response, newest first. */
export const myGamesSchema = z.object({
  games: z.array(
    z.object({
      slug: slugSchema,
      /** The name of the game. For a puzzle that is not a boss, see `gameWords`. */
      bossName: z.string(),
      siteUrl: z.string(),
      status: gameStatusSchema,
      official: z.boolean(),
      total: countsSchema,
    }),
  ),
  /** How many games this account may have published at once. */
  maxPublished: z.int(),
});
export type MyGames = z.infer<typeof myGamesSchema>;

/** GET and PUT /api/my/games/:slug response, for the maker of the game only. */
export const myGameSchema = z.object({
  slug: slugSchema,
  revision: z.int().min(1),
  status: gameStatusSchema,
  official: z.boolean(),
  siteUrl: z.string(),
  config: gameConfigSchema,
  /** False for a draft made before signing in. Publishing needs an account. */
  saved: z.boolean(),
  /** `gameFeatures` in `@bms/core` turns these into what the maker may use on this game. */
  plans: z.array(planIdSchema),
});
export type MyGame = z.infer<typeof myGameSchema>;

/**
 * PUT /api/my/games/:slug request. `revision` is the one the page has loaded. If the game was
 * changed since, for example in another tab, the server answers `conflict` and saves nothing.
 */
export const updateGameSchema = z.strictObject({
  revision: z.int().min(1),
  config: gameConfigSchema,
});
export type UpdateGame = z.infer<typeof updateGameSchema>;

/** GET and POST /api/my/games/:slug/domain response: how to prove that the site is yours. */
export const domainProofSchema = z.object({
  /** True once the site was checked. */
  official: z.boolean(),
  /** Goes in the <head> of the page. */
  metaTag: z.string(),
  /** Or a TXT record with this name and value. */
  dnsName: z.string(),
  dnsValue: z.string(),
});
export type DomainProof = z.infer<typeof domainProofSchema>;
