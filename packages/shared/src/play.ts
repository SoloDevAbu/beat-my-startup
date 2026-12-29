import { z } from 'zod';
import { difficultySchema } from './boss.ts';
import { mergeMovesSchema } from './merge.ts';
import { plainText } from './text.ts';

export const outcomeSchema = z.enum(['win', 'lose']);
export type Outcome = z.infer<typeof outcomeSchema>;

export const seedSchema = z.int().min(0).max(0xffff_ffff);

/**
 * What the game measures in one attempt. All numbers are whole, so round before sending.
 * The browser can lie, so the server checks it.
 */
export const playStatsSchema = z
  .strictObject({
    outcome: outcomeSchema,
    /** Fight time, without pauses. The game must end a fight before this maximum. */
    durationMs: z.int().min(0).max(600_000),
    /** Share of the boss's total health removed, in thousandths. 1000 on a win, never on a loss. */
    bossDamagePermille: z.int().min(0).max(1_000),
    stageReached: z.union([z.literal(1), z.literal(2), z.literal(3)]),
    hitsTaken: z.int().min(0).max(100),
    dashes: z.int().min(0).max(1_000),
  })
  .refine((s) => (s.outcome === 'win') === (s.bossDamagePermille === 1_000), {
    message: 'A win means all boss health was removed, and only a win does',
  })
  .refine((s) => s.outcome === 'lose' || s.stageReached === 3, {
    message: 'A win needs stage 3',
  });
export type PlayStats = z.infer<typeof playStatsSchema>;

/**
 * Signed by the server for one attempt. Each session can be submitted once. The page may fetch
 * the next session during a fight, so that a restart does not wait for the network.
 */
export const playSessionClaimsSchema = z.strictObject({
  v: z.literal(1),
  sessionId: z.uuid(),
  gameId: z.uuid(),
  /** Revision of the boss config that was played, so later edits don't affect the check. */
  revision: z.int().min(1),
  seed: seedSchema,
  /** Only for a merge game: what the server needs to play it again, also after an edit. */
  merge: difficultySchema.optional(),
  /** Unix milliseconds. */
  issuedAt: z.int().min(0),
  expiresAt: z.int().min(0),
});
export type PlaySessionClaims = z.infer<typeof playSessionClaimsSchema>;

/** `base64url(claims JSON) + "." + base64url(HMAC-SHA-256)`. Opaque to the browser. */
export const playTokenSchema = z
  .string()
  .max(1_024)
  .regex(/^[\w-]+\.[\w-]+$/);

/**
 * POST /api/games/:slug/sessions request. `revision` is the one the page has loaded. If the boss
 * was edited since, the server answers `conflict` and the page reloads the game.
 */
export const createPlaySessionSchema = z.strictObject({ revision: z.int().min(1) });
export type CreatePlaySession = z.infer<typeof createPlaySessionSchema>;

/** POST /api/games/:slug/sessions response. */
export const playSessionSchema = z.object({ token: playTokenSchema, seed: seedSchema });
export type PlaySession = z.infer<typeof playSessionSchema>;

export const PLAYER_NAME_MAX = 16;
export const playerNameSchema = plainText(PLAYER_NAME_MAX);

/** POST /api/plays request. The browser never sends a score. */
export const submitPlaySchema = z.union([
  z.strictObject({ token: playTokenSchema, stats: playStatsSchema }),
  /** A merge game sends what the player did, and the server plays it again to find the result. */
  z.strictObject({
    token: playTokenSchema,
    rules: z.int().min(1),
    moves: mergeMovesSchema,
  }),
]);
export type SubmitPlay = z.infer<typeof submitPlaySchema>;

/** POST /api/plays response. */
export const playReceiptSchema = z.object({
  /** Proves the win when a player asks for the prize. Never put it in a link or a public answer. */
  playId: z.uuid(),
  /** For public links, such as a score card. */
  shareId: z.uuid(),
  outcome: outcomeSchema,
  score: z.int().min(0),
  /** False when the result failed a plausibility check: no leaderboard and no prize. */
  accepted: z.boolean(),
});
export type PlayReceipt = z.infer<typeof playReceiptSchema>;

/** POST /api/plays/name request. `playId` proves that this is the player's own fight. */
export const namePlaySchema = z.strictObject({ playId: z.uuid(), name: playerNameSchema });
export type NamePlay = z.infer<typeof namePlaySchema>;

/** GET /api/games/:slug/leaderboard response: the best fight of each name, best first. */
export const leaderboardSchema = z.object({
  entries: z.array(z.object({ name: z.string(), score: z.int(), outcome: outcomeSchema })),
});
export type Leaderboard = z.infer<typeof leaderboardSchema>;

/**
 * GET /api/weekly response: the most played bosses of the last 7 days, sponsored ones first.
 * GET /api/weekly/hardest response: the ones that fewest players beat, with their best player. Both
 * list only games whose maker has proven that the site is theirs.
 */
export const weeklySchema = z.object({
  bosses: z.array(
    z.object({
      slug: z.string(),
      revision: z.int(),
      bossName: z.string(),
      productName: z.string(),
      sponsored: z.boolean(),
      plays: z.int(),
      wins: z.int(),
      /** The best named player of all time. */
      champion: z.object({ name: z.string(), score: z.int() }).nullish(),
    }),
  ),
});
export type Weekly = z.infer<typeof weeklySchema>;

/** The fight behind a shared link, which the server puts in the page next to the game. */
export const dareSchema = z.object({
  slug: z.string(),
  name: z.string().nullable(),
  score: z.int(),
});
export type Dare = z.infer<typeof dareSchema>;

export const dareText = ({ name, score }: Dare) =>
  `${name ?? 'A friend'} scored ${score.toLocaleString('en-US')} points. Can you beat that?`;
