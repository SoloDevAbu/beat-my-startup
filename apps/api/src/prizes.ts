import { gameFeatures, LIMITS, plansOfGame } from '@bms/core';
import {
  createDb,
  type Db,
  games,
  plays,
  prizeClaims,
  prizes as prizeTable,
  winners,
} from '@bms/db';
import {
  claimPrizeSchema,
  type Feature,
  type UnlockedPrize,
  unlockedPrizeSchema,
  unlockPrizeSchema,
} from '@bms/shared';
import { and, eq, gt, lte } from 'drizzle-orm';
import { type Context, Hono } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { csrf } from 'hono/csrf';
import { siteOrigin } from './auth.ts';
import { loadEntitlements } from './billing.ts';
import { type AppEnv, fail, readJson } from './context.ts';
import { prizeCodeEmail, verifyPlayerEmail } from './emails.ts';
import { randomToken, sha256 } from './hash.ts';
import { useLimit } from './rate-limit.ts';

type Game = typeof games.$inferSelect;

const CLAIM_MS = LIMITS.prizeClaimHours * 3_600_000;

/** The prize that players can win now: it needs the plan and proof that the site is the maker's. */
export async function activePrize(db: Db, game: Game, features: ReadonlySet<Feature>) {
  if (game.status !== 'published' || !game.official || !features.has('prize-code')) return null;
  const [prize] = await db.select().from(prizeTable).where(eq(prizeTable.gameId, game.id));
  return prize ?? null;
}

async function prizeOf(db: Db, game: Game) {
  const paid = await loadEntitlements(db, game.ownerId, Date.now());
  return activePrize(db, game, gameFeatures(plansOfGame(paid, game.id)));
}

const noPrize = (c: Context) => fail(c, 404, 'not-found', 'This prize is not available any more.');
const usedWin = (c: Context) =>
  fail(c, 409, 'conflict', 'This win already unlocked a prize for another email address.');

/** From a win to a code. The code leaves the server only in `/unlock` and in the email after it. */
export const prizes = new Hono<AppEnv>()
  .use(csrf())
  .use(bodyLimit({ maxSize: 2_000 }))
  .use((c, next) => {
    c.header('cache-control', 'no-store');
    return next();
  });

prizes.post('/claims', async (c) => {
  const body = await readJson(c, claimPrizeSchema);
  if (!body) return fail(c, 400, 'invalid-request', 'Please check the email address.');
  const db = createDb(c.env.DB);
  const { playId, email, wantsNews } = body;

  const visitor = c.req.header('cf-connecting-ip') ?? 'unknown';
  // The limit of the visitor comes first, so that one visitor cannot use up someone's address.
  const allowed =
    (await useLimit(db, `prize:${visitor}`, LIMITS.prizeClaimsPerVisitor)).allowed &&
    (await useLimit(db, `prize:${email}`, LIMITS.prizeEmailsPerAddress)).allowed;
  if (!allowed) return fail(c, 429, 'rate-limited', 'Too many tries. Please wait an hour.');

  const now = Date.now();
  const [win] = await db
    .select({ game: games })
    .from(plays)
    .innerJoin(games, eq(games.id, plays.gameId))
    .where(
      and(
        eq(plays.id, playId),
        eq(plays.outcome, 'win'),
        eq(plays.accepted, true),
        gt(plays.createdAt, new Date(now - CLAIM_MS)),
      ),
    );
  if (!win) return fail(c, 404, 'not-found', 'We cannot find this win. Beat the boss again!');
  if (!(await prizeOf(db, win.game))) return noPrize(c);
  const [used] = await db.select().from(winners).where(eq(winners.playId, playId));
  if (used && used.email !== email) return usedWin(c);

  const token = randomToken();
  const tokenHash = await sha256(token);
  await db.batch([
    db.delete(prizeClaims).where(lte(prizeClaims.expiresAt, new Date(now))),
    db.insert(prizeClaims).values({
      tokenHash,
      gameId: win.game.id,
      playId,
      email,
      wantsNews,
      expiresAt: new Date(now + CLAIM_MS),
    }),
  ]);
  // The part after # is never sent to a server. The page has a button, because mail scanners open
  // every link they see.
  const link = `${siteOrigin(c.env, c.req.url)}/prize#${token}`;
  await c
    .get('services')
    .email.send(verifyPlayerEmail(email, win.game.config.bossName, link, tokenHash));
  return c.json({ ok: true });
});

prizes.post('/unlock', async (c) => {
  const body = await readJson(c, unlockPrizeSchema);
  if (!body) return fail(c, 400, 'invalid-request', 'This link is not complete.');
  const db = createDb(c.env.DB);
  const now = new Date();
  const [found] = await db
    .select({ claim: prizeClaims, game: games })
    .from(prizeClaims)
    .innerJoin(games, eq(games.id, prizeClaims.gameId))
    .where(
      and(eq(prizeClaims.tokenHash, await sha256(body.token)), gt(prizeClaims.expiresAt, now)),
    );
  if (!found) return fail(c, 404, 'not-found', 'This link is too old. Beat the boss again!');
  const { claim, game } = found;
  const prize = await prizeOf(db, game);
  if (!prize) return noPrize(c);

  // Only now is the address proven, so only now may the consent be saved.
  const newsConsentAt = claim.wantsNews ? now : null;
  const [winner] = await db
    .insert(winners)
    .values({
      id: crypto.randomUUID(),
      gameId: game.id,
      email: claim.email,
      playId: claim.playId,
      verifiedAt: now,
      newsConsentAt,
    })
    // No target: either this email has the prize already, or this win was used by someone else.
    .onConflictDoNothing()
    .returning();
  const [saved] = winner
    ? [winner]
    : await db
        .select()
        .from(winners)
        .where(and(eq(winners.gameId, game.id), eq(winners.email, claim.email)));
  if (!saved) return usedWin(c);

  if (winner) {
    const origin = siteOrigin(c.env, c.req.url);
    const message = prizeCodeEmail({
      to: saved.email,
      prize,
      game,
      dataUrl: `${origin}/my-data/${saved.id}`,
    });
    // They see the code on the page anyway, so a lost email must not hide it.
    await c.get('services').email.send(message).catch(console.error);
  } else if (newsConsentAt && !saved.newsConsentAt) {
    // Someone who won before may still say yes.
    await db.update(winners).set({ newsConsentAt }).where(eq(winners.id, saved.id));
  }
  // A later visit with the same link must not undo a "stop" that came in between.
  await db
    .update(prizeClaims)
    .set({ wantsNews: false })
    .where(eq(prizeClaims.tokenHash, claim.tokenHash));

  return c.json(
    unlockedPrizeSchema.parse({
      productName: game.config.productName,
      siteUrl: game.siteUrl,
      label: prize.label,
      code: prize.code,
    }) satisfies UnlockedPrize,
  );
});
