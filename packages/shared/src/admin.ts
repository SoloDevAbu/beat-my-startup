import { z } from 'zod';
import { gameStatusSchema } from './account.ts';
import { slugSchema } from './api.ts';

/** POST /api/removals request, from the "remove my site" page. */
export const createRemovalSchema = z.strictObject({
  /** A game link or the website that the game is about. */
  url: z
    .string()
    .trim()
    .max(2_048)
    .regex(/\S\.\S|\/g\/\S/),
  email: z.email().max(254),
  reason: z.string().trim().max(1_000),
});
export type CreateRemoval = z.infer<typeof createRemovalSchema>;

/** GET /api/admin/games response: up to 50 games, newest first. */
export const adminGamesSchema = z.object({
  games: z.array(
    z.object({
      slug: slugSchema,
      bossName: z.string(),
      siteUrl: z.string(),
      status: gameStatusSchema,
      official: z.boolean(),
      /** Unix milliseconds. Null when the boss is not sponsored now. */
      sponsoredUntil: z.int().nullable(),
    }),
  ),
});
export type AdminGames = z.infer<typeof adminGamesSchema>;

/** GET /api/admin/removals response: the 50 oldest open requests. */
export const adminRemovalsSchema = z.object({
  /** How many are open in all. */
  open: z.int(),
  removals: z.array(
    z.object({
      id: z.uuid(),
      url: z.string(),
      email: z.string(),
      reason: z.string(),
      /** Unix milliseconds. */
      createdAt: z.int(),
    }),
  ),
});
export type AdminRemovals = z.infer<typeof adminRemovalsSchema>;
