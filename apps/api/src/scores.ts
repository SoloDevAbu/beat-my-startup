import { isSafeText } from '@bms/ai';
import { LIMITS } from '@bms/core';
import { createDb, type Db, games, plays } from '@bms/db';
import {
  type Leaderboard,
  leaderboardSchema,
  namePlaySchema,
  type Outcome,
  PLAYER_NAME_MAX,
} from '@bms/shared';
import { and, asc, desc, eq, exists, isNotNull, notInArray, sql } from 'drizzle-orm';
import { type Context, Hono } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import type { CardPlay } from './card/card.ts';
import { type AppEnv, fail, readJson } from './context.ts';
import { useLimit, visitorNetwork } from './rate-limit.ts';

/** A saved fight for a shared link. Refused results and fights of other games answer undefined. */
export async function findSharedPlay(
  db: Db,
  slug: string,
  shareId: string | undefined,
): Promise<CardPlay | undefined> {
  if (!shareId) return undefined;
  const { outcome, score, durationMs, playerName } = plays;
  const [play] = await db
    .select({ outcome, score, durationMs, playerName })
    .from(plays)
    .innerJoin(games, eq(games.id, plays.gameId))
    .where(and(eq(plays.shareId, shareId), eq(plays.accepted, true), eq(games.slug, slug)));
  return play;
}

/** Folds only A to Z, exactly like SQLite's lower(). */
const lower = (name: string) => name.replace(/[A-Z]/g, (letter) => letter.toLowerCase());

/** The best named fights of one game. One name appears once, so nobody can fill the whole list. */
export async function findLeaderboard(db: Db, slug: string): Promise<Leaderboard> {
  const { outcome, score, playerName: name, createdAt } = plays;
  const size = LIMITS.leaderboardSize;
  const best = new Map<string, { name: string | null; score: number; outcome: Outcome }>();
  // Reads from the top and stops early, because a popular game has very many fights. Each round
  // finds at least one new name, or it was the last.
  for (let round = 0; round < size && best.size < size; round++) {
    const seen = [...best.values()].flatMap((entry) => entry.name ?? []);
    const rows = await db
      .select({ name, score, outcome })
      .from(plays)
      .innerJoin(games, eq(games.id, plays.gameId))
      .where(
        and(
          eq(games.slug, slug),
          eq(plays.accepted, true),
          isNotNull(name),
          notInArray(sql`lower(${name})`, seen.map(lower)),
        ),
      )
      .orderBy(desc(score), asc(createdAt))
      .limit(size * 5);
    for (const row of rows) {
      const key = lower(row.name ?? '');
      if (!best.has(key)) best.set(key, row);
    }
    if (rows.length < size * 5) break;
  }
  return leaderboardSchema.parse({ entries: [...best.values()].slice(0, size) });
}

/** POST /api/plays/name: puts a player on the leaderboard. */
export const playNames = new Hono<AppEnv>().post(
  '/',
  bodyLimit({ maxSize: 1_000 }),
  async (c: Context<AppEnv>) => {
    const body = await readJson(c, namePlaySchema);
    if (!body) return fail(c, 400, 'invalid-request', `Use 1 to ${PLAYER_NAME_MAX} letters.`);
    const db = createDb(c.env.DB);
    const limit = await useLimit(db, `name:${visitorNetwork(c)}`, LIMITS.namesPerVisitor);
    if (!limit.allowed) {
      return fail(c, 429, 'rate-limited', 'That is a lot of names. Please try again later.');
    }
    if (!isSafeText(body.name)) {
      return fail(c, 400, 'invalid-request', 'Please choose another name.');
    }
    const published = db
      .select({ id: games.id })
      .from(games)
      .where(and(eq(games.id, plays.gameId), eq(games.status, 'published')));
    const [named] = await db
      .update(plays)
      .set({ playerName: body.name })
      .where(and(eq(plays.id, body.playId), eq(plays.accepted, true), exists(published)))
      .returning({ id: plays.id });
    return named ? c.json({ ok: true }) : fail(c, 404, 'not-found', 'This fight was not saved.');
  },
);
