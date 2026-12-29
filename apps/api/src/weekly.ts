import { LIMITS } from '@bms/core';
import { createDb, type Db, gameDays, games, plays } from '@bms/db';
import { gameWords, type Weekly, weeklySchema } from '@bms/shared';
import { DEMO_MERGE_ID } from '@bms/shared/demo-merges';
import { and, asc, desc, eq, gte, isNotNull, notLike, sql } from 'drizzle-orm';
import { type Context, Hono } from 'hono';
import { html } from 'hono/html';
import type { AppEnv } from './context.ts';
import { showAppAfterError } from './public-games.ts';
import { showSitePage } from './site-pages.ts';

const WEEK_MS = 7 * 86_400_000;

type List = 'popular' | 'hardest';

/** The hardest bosses are ordered by results alone, so a sponsor cannot buy a place there. */
async function findWeekly(db: Db, list: List): Promise<Weekly['bosses']> {
  const now = Date.now();
  const firstDay = new Date(now - WEEK_MS + 86_400_000).toISOString().slice(0, 10);
  const total = (column: typeof gameDays.plays | typeof gameDays.wins) =>
    sql<number>`coalesce(sum(${column}), 0)`;
  const sponsored = sql<number>`coalesce(${games.sponsoredUntil}, 0) > ${now}`;
  const fights = total(gameDays.plays);
  const winRate = sql`1.0 * ${total(gameDays.wins)} / ${fights}`;
  const rows = await db
    .select({
      slug: games.slug,
      revision: games.revision,
      config: games.config,
      sponsored,
      plays: fights,
      wins: total(gameDays.wins),
    })
    .from(games)
    .leftJoin(gameDays, and(eq(gameDays.gameId, games.id), gte(gameDays.day, firstDay)))
    // There is a demo puzzle for every category, and they would leave no room for makers.
    .where(
      and(
        eq(games.status, 'published'),
        eq(games.official, true),
        notLike(games.id, `${DEMO_MERGE_ID}%`),
      ),
    )
    .groupBy(games.id)
    .having(list === 'hardest' ? gte(fights, LIMITS.rankedBossPlays) : undefined)
    .orderBy(
      ...(list === 'hardest' ? [asc(winRate)] : [desc(sponsored)]),
      desc(fights),
      desc(games.createdAt),
    )
    .limit(LIMITS.weeklyBosses);
  return rows.map(({ config, ...row }) => {
    const sponsored = Boolean(row.sponsored);
    return { ...row, sponsored, bossName: gameWords(config).name, productName: config.productName };
  });
}

async function findChampion(db: Db, slug: string) {
  const [best = null] = await db
    .select({ name: sql<string>`${plays.playerName}`, score: plays.score })
    .from(plays)
    .innerJoin(games, eq(games.id, plays.gameId))
    .where(and(eq(games.slug, slug), eq(plays.accepted, true), isNotNull(plays.playerName)))
    .orderBy(desc(plays.score), asc(plays.createdAt))
    .limit(1);
  return best;
}

export const weekly = new Hono<AppEnv>()
  .get('/', async (c) => {
    const bosses = await findWeekly(createDb(c.env.DB), 'popular');
    // Short, so that a game that is taken down also disappears here soon. An error must not be kept.
    c.header('cache-control', 'public, max-age=60');
    return c.json(weeklySchema.parse({ bosses }));
  })
  .get('/hardest', async (c) => {
    const db = createDb(c.env.DB);
    const bosses = await Promise.all(
      (await findWeekly(db, 'hardest')).map(async (boss) => ({
        ...boss,
        champion: await findChampion(db, boss.slug),
      })),
    );
    c.header('cache-control', 'public, max-age=60');
    return c.json(weeklySchema.parse({ bosses }));
  });

/** Plain links, so that search engines find the games. */
async function weeklyPage(c: Context<AppEnv>, path: string, list: List) {
  const bosses = await findWeekly(createDb(c.env.DB), list);
  const links = html`<ul>
    ${bosses.map(
      (boss) =>
        html`<li>
          <a href="/g/${boss.slug}">${boss.bossName}</a> ${boss.sponsored ? 'Sponsored' : ''}
        </li>`,
    )}
  </ul>`;
  return showSitePage(c, path, links);
}

export const weeklyPages = new Hono<AppEnv>()
  .get('/featured', (c) => weeklyPage(c, '/featured', 'popular'))
  .get('/leaderboard', (c) => weeklyPage(c, '/leaderboard', 'hardest'))
  .onError(showAppAfterError);
