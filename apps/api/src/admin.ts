import { bareHost, parseSiteUrl, siteCacheKey } from '@bms/ai';
import { createDb, games, removalRequests } from '@bms/db';
import {
  type AdminGames,
  type AdminRemovals,
  adminGamesSchema,
  adminRemovalsSchema,
  gameWords,
} from '@bms/shared';
import { DEMO_BOSSES } from '@bms/shared/demo';
import { isDemoMerge } from '@bms/shared/demo-merges';
import { and, asc, desc, eq, isNull, lte, or, sql } from 'drizzle-orm';
import { type Context, Hono } from 'hono';
import { csrf } from 'hono/csrf';
import { getSession, siteOrigin } from './auth.ts';
import { type AppEnv, fail } from './context.ts';
import type { Env } from './services.ts';

/** Fake services have one admin, so that the admin page works with no settings. */
const LOCAL_ADMIN = 'admin@example.com';

/** Set by the owner, not stored in the database, so no bug in the app can make someone an admin. */
export const adminEmails = (env: Env): string[] =>
  (env.ADMIN_EMAILS ?? (env.SERVICES === 'fake' ? LOCAL_ADMIN : ''))
    .split(',')
    .map((email) => email.trim().toLowerCase())
    .filter(Boolean);

const SPONSORED_MS = 7 * 24 * 60 * 60 * 1_000;

const isAdmin = (env: Env, email: string) => {
  // "admin+anything@example.com" works too, so that browser tests can run at the same time.
  const name = env.SERVICES === 'fake' ? email.replace(/\+.*@/, '@') : email;
  return adminEmails(env).includes(name.toLowerCase());
};

const notFound = (c: Context) => fail(c, 404, 'not-found', 'There is nothing here.');

export const admin = new Hono<AppEnv>().use(csrf()).use(async (c, next) => {
  const user = (await getSession(c))?.user;
  // Everyone else gets the same answer as for a page that does not exist.
  if (!user?.emailVerified || !isAdmin(c.env, user.email)) {
    return notFound(c);
  }
  c.header('cache-control', 'no-store');
  return next();
});

/** The page, frame, picture or edit page of a game. */
const OUR_LINK = /^(?:https?:\/\/)?([^/]*)\/(?:g|embed|edit|api\/games)\/([a-z0-9-]+)(?:[/?#].*)?$/;

/** A link to one of our games finds only that game, and a website finds only games about it. */
function matching(text: string, ownOrigin: string) {
  const [, host, slug] = OUR_LINK.exec(text) ?? [];
  // Other websites may have addresses with "/g/" too.
  if (slug && (!host || host === new URL(ownOrigin).host)) return eq(games.slug, slug);
  const url = siteOf(text);
  // Whole names only, so that "x.com" does not find "netflix.com". Any page or subdomain counts,
  // because the owner may name another one than the maker did.
  if (url) {
    const site = bareHost(url);
    const labels = site.split('.');
    // Subdomains of a parent do not count: "a.co.uk" must not find every site in "co.uk". A few are
    // enough, and the database refuses a very long condition.
    const parents = labels
      .slice(1, -1)
      .map((_, i) => labels.slice(i + 1).join('.'))
      .slice(-5);
    return or(
      ...parents.map((parent) => sql`instr(${games.siteKey} || '/', ${`${parent}/`}) = 1`),
      ...parents.map((parent) => sql`instr(${games.siteKey}, ${`${parent}?`}) = 1`),
      sql`instr('.' || ${games.siteKey} || '/', ${`.${site}/`}) > 0`,
      sql`instr('.' || ${games.siteKey}, ${`.${site}?`}) > 0`,
    );
  }
  // `instr` has no special characters, unlike LIKE.
  return or(
    sql`instr(${games.slug}, ${text}) > 0`,
    sql`instr(lower(${games.siteKey}), ${text}) > 0`,
  );
}

function siteOf(text: string): URL | null {
  try {
    return parseSiteUrl(text);
  } catch {
    return null;
  }
}

/** The closest page first, because many bosses may be about pages of one host, such as github.com. */
function closeness(text: string) {
  const url = siteOf(text);
  const key = url ? siteCacheKey(url).toLowerCase() : '';
  const site = sql`lower(${games.siteKey})`;
  // Someone may name a page above or below the one that the maker used.
  return sql`CASE WHEN instr(${key}, ${site}) = 1 THEN length(${site})
    WHEN ${key} <> '' AND instr(${site}, ${key}) = 1 THEN length(${key}) ELSE 0 END`;
}

/** `q` is any part of a game link or website. Without it, the newest games. */
admin.get('/games', async (c) => {
  const text = (c.req.query('q') ?? '').trim().slice(0, 200);
  const rows = await createDb(c.env.DB)
    .select()
    .from(games)
    .where(text ? matching(text.toLowerCase(), siteOrigin(c.env, c.req.url)) : undefined)
    .orderBy(desc(closeness(text)), desc(games.createdAt))
    .limit(50);
  const now = Date.now();
  const list = rows.map((game) => {
    const until = game.sponsoredUntil?.getTime() ?? 0;
    const sponsoredUntil = until > now ? until : null;
    return { ...game, bossName: gameWords(game.config).name, sponsoredUntil };
  });
  return c.json(adminGamesSchema.parse({ games: list }) satisfies AdminGames);
});

admin.post('/games/:slug/hide', async (c) => {
  const [game] = await createDb(c.env.DB)
    .update(games)
    .set({ status: 'hidden', updatedAt: new Date() })
    .where(eq(games.slug, c.req.param('slug')))
    .returning();
  return game ? c.json({ ok: true }) : notFound(c);
});

admin.post('/games/:slug/restore', async (c) => {
  const db = createDb(c.env.DB);
  const isHidden = and(eq(games.slug, c.req.param('slug')), eq(games.status, 'hidden'));
  const [game] = await db.select().from(games).where(isHidden);
  if (!game) return notFound(c);
  // A demo has no maker who could publish it again.
  const isDemo = isDemoMerge(game.id) || DEMO_BOSSES.some(({ id }) => id === game.id);
  if (!isDemo && !game.ownerId && !game.makerKeyHash) {
    // The maker deleted their account, so nobody can use this boss. Without it, the page is free again.
    await db.delete(games).where(isHidden);
    return c.json({ ok: true });
  }
  // Back to a draft, so that the maker decides again whether to publish.
  const status = isDemo ? 'published' : 'draft';
  await db.update(games).set({ status, updatedAt: new Date() }).where(isHidden);
  return c.json({ ok: true });
});

/** Starts one sponsored week now. The Sponsor plan is sold by hand, so nothing else sets it. */
admin.post('/games/:slug/sponsor', async (c) => {
  const db = createDb(c.env.DB);
  const ofSlug = eq(games.slug, c.req.param('slug'));
  const isOver = or(isNull(games.sponsoredUntil), lte(games.sponsoredUntil, new Date()));
  // Only live bosses of a proven site may stand on public lists.
  const [game] = await db
    .update(games)
    .set({ sponsoredUntil: new Date(Date.now() + SPONSORED_MS) })
    .where(and(ofSlug, isOver, eq(games.status, 'published'), eq(games.official, true)))
    .returning();
  if (game) return c.json({ ok: true });
  if (!(await db.$count(games, ofSlug))) return notFound(c);
  const message =
    'Only a live game of a proven site can be sponsored, and only one week at a time.';
  return fail(c, 409, 'conflict', message);
});

admin.post('/games/:slug/end-sponsor', async (c) => {
  const [game] = await createDb(c.env.DB)
    .update(games)
    .set({ sponsoredUntil: null })
    .where(eq(games.slug, c.req.param('slug')))
    .returning();
  return game ? c.json({ ok: true }) : notFound(c);
});

admin.get('/removals', async (c) => {
  const db = createDb(c.env.DB);
  const [rows, open] = await Promise.all([
    db.select().from(removalRequests).orderBy(asc(removalRequests.createdAt)).limit(50),
    db.$count(removalRequests),
  ]);
  const list = rows.map((row) => ({ ...row, createdAt: row.createdAt.getTime() }));
  return c.json(adminRemovalsSchema.parse({ removals: list, open }) satisfies AdminRemovals);
});

/** Deletes the request, because we have no reason to keep the person's email any longer. */
admin.post('/removals/:id/close', async (c) => {
  const [closed] = await createDb(c.env.DB)
    .delete(removalRequests)
    .where(eq(removalRequests.id, c.req.param('id')))
    .returning();
  return closed ? c.json({ ok: true }) : notFound(c);
});
