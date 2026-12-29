import { isInTime, isPlausible, LIMITS, longestPossible, scoreOf } from '@bms/core';
import { createDb, type Db, gameDays, games, plays } from '@bms/db';
import { MERGE_RULES_VERSION, replayMerge } from '@bms/game/merge-rules';
import {
  createPlaySessionSchema,
  isMerge,
  type PlayReceipt,
  type PlaySession,
  type PlaySessionClaims,
  playReceiptSchema,
  type SubmitPlay,
  slugSchema,
  submitPlaySchema,
} from '@bms/shared';
import { and, eq, sql } from 'drizzle-orm';
import { type Context, Hono } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { type AppEnv, fail, readJson } from './context.ts';
import { createPlayToken, readPlayToken } from './play-token.ts';
import { useLimit, visitorNetwork } from './rate-limit.ts';

/** What players do. No route here needs an account or a cookie. */
export const playRoutes = new Hono<AppEnv>();

/** Set on each route, because a rule for all of `/api` would also hold for other files' routes. */
const smallBody = bodyLimit({ maxSize: 4_000 });

const tooMany = (c: Context) =>
  fail(c, 429, 'rate-limited', 'That is a lot of games. Take a short break and try again.');
const notFound = (c: Context) => fail(c, 404, 'not-found', 'This game does not exist.');

async function findPublished(db: Db, slug: string | undefined) {
  const parsed = slugSchema.safeParse(slug);
  if (!parsed.success) return undefined;
  const [game] = await db
    .select({ id: games.id, revision: games.revision, config: games.config })
    .from(games)
    .where(and(eq(games.slug, parsed.data), eq(games.status, 'published')));
  return game;
}

/** Adds one to today's counters of a game. Days are in UTC. */
const countToday = (db: Db, gameId: string, add: { plays?: 1; wins?: 0 | 1; shares?: 1 }) => {
  const { plays = 0, wins = 0, shares = 0 } = add;
  const day = new Date().toISOString().slice(0, 10);
  return db
    .insert(gameDays)
    .values({ gameId, day, plays, wins, shares })
    .onConflictDoUpdate({
      target: [gameDays.gameId, gameDays.day],
      set: {
        plays: sql`${gameDays.plays} + ${plays}`,
        wins: sql`${gameDays.wins} + ${wins}`,
        shares: sql`${gameDays.shares} + ${shares}`,
      },
    });
};

playRoutes.post('/games/:slug/sessions', smallBody, async (c) => {
  const body = await readJson(c, createPlaySessionSchema);
  if (!body) return fail(c, 400, 'invalid-request', 'This game could not start.');
  const db = createDb(c.env.DB);
  if (!(await useLimit(db, `play:${visitorNetwork(c)}`, LIMITS.playsPerVisitor)).allowed) {
    return tooMany(c);
  }
  const game = await findPublished(db, c.req.param('slug'));
  if (!game) return notFound(c);
  if (game.revision !== body.revision) {
    return fail(c, 409, 'conflict', 'This game was just changed. Reload to play the new one.');
  }
  const now = Date.now();
  const seed = crypto.getRandomValues(new Uint32Array(1))[0] ?? 0;
  const token = await createPlayToken(c.env, {
    v: 1,
    sessionId: crypto.randomUUID(),
    gameId: game.id,
    revision: game.revision,
    seed,
    ...(isMerge(game.config) && { merge: game.config.difficulty }),
    issuedAt: now,
    expiresAt: now + LIMITS.playSessionMinutes * 60_000,
  });
  return c.json({ token, seed } satisfies PlaySession);
});

/** 540 drops with numbers of five and three digits. */
const playBody = bodyLimit({ maxSize: 10_000 });

playRoutes.post('/plays', playBody, async (c) => {
  const body = await readJson(c, submitPlaySchema);
  const claims = body && (await readPlayToken(c.env, body.token));
  if (!body || !claims) return fail(c, 400, 'invalid-request', 'This result could not be read.');
  const db = createDb(c.env.DB);
  const findReceipt = async (): Promise<PlayReceipt | null> => {
    const [play] = await db.select().from(plays).where(eq(plays.id, claims.sessionId));
    return play ? playReceiptSchema.parse({ ...play, playId: play.id }) : null;
  };
  // A page may send the same result again when the first answer got lost. The first one counts.
  const earlier = await findReceipt();
  if (earlier) return c.json(earlier);

  const now = Date.now();
  if (now > claims.expiresAt) {
    return fail(c, 400, 'invalid-request', 'This game took too long to send. Please play again.');
  }

  const [game] = await db.select().from(games).where(eq(games.id, claims.gameId));
  if (game?.status !== 'published') return notFound(c);

  if ('rules' in body && body.rules !== MERGE_RULES_VERSION) {
    // The page is older than the last change of the rules, so playing it again would be unfair.
    return fail(c, 409, 'conflict', 'This game was just updated. Reload the page to play on.');
  }
  // Playing a game again takes time, and only one answer per session can count.
  if ('rules' in body) {
    const session = useLimit(db, `replay:${claims.sessionId}`, LIMITS.replaysPerSession);
    const network = useLimit(db, `replays:${visitorNetwork(c)}`, LIMITS.replaysPerVisitor);
    if (!(await session).allowed || !(await network).allowed) return tooMany(c);
  }
  const result = checkResult(body, claims, now - claims.issuedAt);
  if (!result) return fail(c, 400, 'invalid-request', 'This result could not be read.');
  const insert = db.insert(plays).values({
    id: claims.sessionId,
    shareId: crypto.randomUUID(),
    gameId: game.id,
    revision: claims.revision,
    ...result,
    createdAt: new Date(now),
  });
  try {
    // A batch is one transaction, so a play is counted exactly once.
    if (result.accepted) {
      const wins = result.outcome === 'win' ? 1 : 0;
      await db.batch([insert, countToday(db, game.id, { plays: 1, wins })]);
    } else {
      await insert;
    }
  } catch (error) {
    // The same result arrived twice at the same moment, and the other request saved it.
    const saved = await findReceipt();
    if (!saved) throw error;
    return c.json(saved);
  }
  return c.json(await findReceipt());
});

type Result = Pick<typeof plays.$inferInsert, 'outcome' | 'score' | 'durationMs' | 'accepted'>;

/** Null when the page sent the result of another kind of game. */
function checkResult(body: SubmitPlay, claims: PlaySessionClaims, passedMs: number): Result | null {
  if ('stats' in body) {
    if (claims.merge) return null;
    const { stats } = body;
    const { outcome, durationMs } = stats;
    return { outcome, durationMs, score: scoreOf(stats), accepted: isPlausible(stats, passedMs) };
  }
  if (!claims.merge) return null;
  // Not worth the time to play it again.
  const lastStep = body.moves.at(-1)?.[0] ?? 0;
  const isEarly = !isInTime((lastStep / 60) * 1_000, passedMs);
  const stats = isEarly
    ? null
    : replayMerge(claims.seed, claims.merge, body.moves, longestPossible(passedMs));
  // Saved all the same, so that the session is used up.
  if (!stats) return { outcome: 'lose', durationMs: 0, score: 0, accepted: false };
  const { outcome, durationMs, score } = stats;
  return { outcome, durationMs, score, accepted: isInTime(durationMs, passedMs) };
}

/** The page calls this when a player shares a score. */
playRoutes.post('/games/:slug/shares', async (c) => {
  const db = createDb(c.env.DB);
  const game = await findPublished(db, c.req.param('slug'));
  if (!game) return notFound(c);
  const limit = await useLimit(
    db,
    `share:${game.id}:${visitorNetwork(c)}`,
    LIMITS.sharesPerVisitor,
  );
  // Not an error for the player: sharing worked, and we only stop counting it.
  if (limit.allowed) await countToday(db, game.id, { shares: 1 });
  return c.json({ ok: true });
});
