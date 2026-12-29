import {
  bareHost,
  findOwnNames,
  isSafeText,
  ownershipProof,
  provesOwnership,
  SITE_LIMITS,
} from '@bms/ai';
import { type Entitlements, gameFeatures, LIMITS, maxPublished, plansOfGame } from '@bms/core';
import { createDb, gameDays, games } from '@bms/db';
import {
  type BossConfig,
  domainProofSchema,
  gameStatsSchema,
  type MyGame,
  type MyGames,
  myGameSchema,
  myGamesSchema,
  slugSchema,
  updateGameSchema,
} from '@bms/shared';
import { and, desc, eq, ne, sql } from 'drizzle-orm';
import { type Context, Hono } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { csrf } from 'hono/csrf';
import { authSettings } from './auth.ts';
import { loadEntitlements } from './billing.ts';
import { type AppEnv, fail, readJson } from './context.ts';
import { sign } from './hash.ts';
import { getMaker, ownsGame } from './maker.ts';
import { myPrize } from './my-prize.ts';
import { useLimit } from './rate-limit.ts';
import { isPageBlocked, PAGE_IS_BLOCKED } from './taken-down.ts';
<<<<<<< HEAD
import { findUnsafeText, refuseText, textsOf } from './text-rules.ts';
=======
>>>>>>> origin/main

type Game = typeof games.$inferSelect;

// Zero when a game has no days yet.
const total = {
  plays: sql<number>`coalesce(sum(${gameDays.plays}), 0)`,
  wins: sql<number>`coalesce(sum(${gameDays.wins}), 0)`,
  shares: sql<number>`coalesce(sum(${gameDays.shares}), 0)`,
};

/** The first new text that fails the filter. Text that was already there is not checked again. */
function findUnsafeText(game: Game, next: BossConfig): string | undefined {
  const before = new Set(textsOf(game.config));
  const { productName } = game.config;
  const { allowed } = findOwnNames({ productName, key: game.siteKey });
  return textsOf(next).find((text) => !before.has(text) && !isSafeText(text, allowed));
}

const textsOf = (config: BossConfig) => [
  config.productName,
  config.bossName,
  config.bossTitle,
  config.introLine,
  config.enrageLine,
  config.defeatLine,
  config.victoryLine,
  ...config.taunts,
  ...config.attacks.map((attack) => attack.label),
];

const notFound = (c: Context) => fail(c, 404, 'not-found', 'This game does not exist.');
const toMyGame = (game: Game, paid: Entitlements): MyGame =>
  myGameSchema.parse({ ...game, saved: game.ownerId !== null, plans: plansOfGame(paid, game.id) });
const paidBy = (c: Context<AppEnv>) =>
  loadEntitlements(createDb(c.env.DB), c.get('game').ownerId, Date.now());

/** Everything a maker does with their own games. */
export const myGames = new Hono<AppEnv>()
  .use(csrf())
  .use(bodyLimit({ maxSize: 32_000 }))
  .use((c, next) => {
    c.header('cache-control', 'no-store');
    return next();
  });

myGames.get('/', async (c) => {
  const { userId } = await getMaker(c);
  if (!userId) return fail(c, 401, 'not-signed-in', 'Please sign in first.');
  const db = createDb(c.env.DB);
  const rows = await db
    .select({ game: games, total })
    .from(games)
    .leftJoin(gameDays, eq(gameDays.gameId, games.id))
    .where(eq(games.ownerId, userId))
    .groupBy(games.id)
    .orderBy(desc(games.createdAt));
  const list = rows.map(({ game, total }) => ({
    ...game,
    bossName: game.config.bossName,
    total,
  }));
  const max = maxPublished(await loadEntitlements(db, userId, Date.now()));
  return c.json(myGamesSchema.parse({ games: list, maxPublished: max }) satisfies MyGames);
});

// Every route below gets a game that belongs to the maker. Someone else's game answers exactly like
// one that does not exist, so nobody can find out which drafts exist.
// The pattern also matches "/:slug" itself.
myGames.use('/:slug/*', async (c, next) => {
  const slug = slugSchema.safeParse(c.req.param('slug'));
  if (!slug.success) return notFound(c);
  const [game] = await createDb(c.env.DB).select().from(games).where(eq(games.slug, slug.data));
  if (!game || !ownsGame(await getMaker(c), game)) return notFound(c);
  c.set('game', game);
  return next();
});

myGames.route('/', myPrize);

myGames.get('/:slug', async (c) => c.json(toMyGame(c.get('game'), await paidBy(c))));

myGames.put('/:slug', async (c) => {
  const body = await readJson(c, updateGameSchema);
  if (!body) return fail(c, 400, 'invalid-request', 'Some of the boss is missing or too long.');
<<<<<<< HEAD
  const unsafe = findUnsafeText(c.get('game'), textsOf(body.config));
  if (unsafe !== undefined) return refuseText(c, unsafe);
=======
  const bad = findUnsafeText(c.get('game'), body.config);
  if (bad) {
    const message = `Please change “${bad}”. Bosses can't use insults, adult or political words, or links.`;
    return fail(c, 400, 'invalid-request', message);
  }
>>>>>>> origin/main
  const [saved] = await createDb(c.env.DB)
    .update(games)
    .set({ config: body.config, revision: body.revision + 1, updatedAt: new Date() })
    .where(and(eq(games.id, c.get('game').id), eq(games.revision, body.revision)))
    .returning();
  if (!saved) {
    return fail(c, 409, 'conflict', 'This boss was changed somewhere else.');
  }
  return c.json(toMyGame(saved, await paidBy(c)));
});

myGames.delete('/:slug', async (c) => {
  // A game that was taken down stays, so that its maker cannot remove the record and start again.
  const [gone] = await createDb(c.env.DB)
    .delete(games)
    .where(and(eq(games.id, c.get('game').id), ne(games.status, 'hidden')))
    .returning();
  return gone ? c.json({ ok: true }) : hidden(c);
});

myGames.post('/:slug/publish', async (c) => {
  const game = c.get('game');
  if (!game.ownerId) return fail(c, 401, 'not-signed-in', 'Sign in to publish your boss.');
  if (game.status === 'hidden') return hidden(c);
  const db = createDb(c.env.DB);
  if (await isPageBlocked(db, game)) return fail(c, 403, 'forbidden', PAGE_IS_BLOCKED);
  const paid = await paidBy(c);
  const max = maxPublished(paid);
  // Counting inside the update stops two requests at the same moment from passing the limit.
  const others = sql`(SELECT count(*) FROM games AS other WHERE other.owner_id = ${game.ownerId}
    AND other.status = 'published' AND other.id <> ${game.id})`;
  const [saved] = await db
    .update(games)
    .set({ status: 'published', updatedAt: new Date() })
    .where(and(eq(games.id, game.id), ne(games.status, 'hidden'), sql`${others} < ${max}`))
    .returning();
  if (saved) return c.json(toMyGame(saved, paid));
  const message = `Your plan allows ${max} published bosses. Unpublish one first.`;
  return fail(c, 403, 'plan-required', message);
});

myGames.post('/:slug/unpublish', async (c) => {
  const [saved] = await createDb(c.env.DB)
    .update(games)
    .set({ status: 'draft', updatedAt: new Date() })
    .where(and(eq(games.id, c.get('game').id), ne(games.status, 'hidden')))
    .returning();
  return saved ? c.json(toMyGame(saved, await paidBy(c))) : hidden(c);
});

myGames.get('/:slug/stats', async (c) => {
  const db = createDb(c.env.DB);
  const ofGame = eq(gameDays.gameId, c.get('game').id);
  const [sum] = await db.select(total).from(gameDays).where(ofGame);
  const hasDays = gameFeatures(plansOfGame(await paidBy(c), c.get('game').id)).has('full-stats');
  const days = hasDays
    ? await db.select().from(gameDays).where(ofGame).orderBy(desc(gameDays.day)).limit(30)
    : null;
  return c.json(gameStatsSchema.parse({ total: sum, days }));
});

myGames.use('/:slug/domain', async (c, next) => {
  const { ownerId, siteUrl } = c.get('game');
  if (!ownerId) return fail(c, 401, 'not-signed-in', 'Sign in to prove that this is your site.');
  const site = new URL(siteUrl);
  // Different for every account and site, so nobody can use a tag that someone else added.
  const token = await sign(
    authSettings(c.env, c.req.url).secret,
    `site-owner:${ownerId}:${bareHost(site)}`,
  );
  c.set('claim', { ownerId, site, token: token.slice(0, 32) });
  return next();
});

const toProof = (site: URL, token: string, official: boolean) =>
  domainProofSchema.parse({ official, ...ownershipProof(site, token) });

myGames.get('/:slug/domain', (c) => {
  const { site, token } = c.get('claim');
  return c.json(toProof(site, token, c.get('game').official));
});

myGames.post('/:slug/domain', async (c) => {
  const { ownerId, site, token } = c.get('claim');
  const db = createDb(c.env.DB);
  const limit = await useLimit(db, `domain:${ownerId}`, LIMITS.domainChecksPerAccount);
  if (!limit.allowed) {
    return fail(c, 429, 'rate-limited', 'That is a lot of checks. Please try again in an hour.');
  }
  const { open, lookupTxt } = c.get('services').site;
  const signal = AbortSignal.timeout(SITE_LIMITS.totalMs);
  if (!(await provesOwnership(site, token, { readText: open(signal), lookupTxt, signal }))) {
    const message = 'We did not find the tag or the DNS record yet. DNS can take up to an hour.';
    return fail(c, 422, 'domain-not-verified', message);
  }
  // Every game this account made from the same page, so that the check is needed only once.
  await db
    .update(games)
    .set({ official: true, updatedAt: new Date() })
    .where(and(eq(games.ownerId, ownerId), eq(games.siteKey, c.get('game').siteKey)));
  return c.json(toProof(site, token, true));
});

const hidden = (c: Context) =>
  fail(c, 403, 'forbidden', 'We took this boss down, so it cannot be published or deleted.');
