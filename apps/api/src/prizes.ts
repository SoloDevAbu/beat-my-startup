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
  prizeTokenSchema,
  type UnlockedPrize,
  unlockedPrizeSchema,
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
import { useLimit, visitorNetwork } from './rate-limit.ts';

type Game = typeof games.$inferSelect;

const CLAIM_MS = LIMITS.prizeClaimHours * 3_600_000;

/** A prize needs the plan and proof that the site is the maker's. */
export const canGivePrize = (game: Game, features: ReadonlySet<Feature>) =>
  game.status === 'published' && game.official && features.has('prize-code');

/** The prize that players can win now. */
async function activePrize(db: Db, game: Game, features: ReadonlySet<Feature>) {
  if (!canGivePrize(game, features)) return null;
  const [prize] = await db.select().from(prizeTable).where(eq(prizeTable.gameId, game.id));
  return prize ?? null;
}

async function prizeOf(db: Db, game: Game) {
  const paid = await loadEntitlements(db, game.ownerId, Date.now());
  return activePrize(db, game, gameFeatures(plansOfGame(paid, game.id)));
}

const noPrize = (c: Context) => fail(c, 404, 'not-found', 'This prize is not available any more.');
const tooMany = (c: Context) =>
  fail(c, 429, 'rate-limited', 'Too many tries. Please wait a while.');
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
  const { playId, email } = body;

  const visitor = await useLimit(db, `prize:${visitorNetwork(c)}`, LIMITS.prizeClaimsPerVisitor);
  if (!visitor.allowed) return tooMany(c);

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
  if (!win)
    return fail(c, 404, 'not-found', 'We cannot find this win. Win once more to get a new one!');
  if (!(await prizeOf(db, win.game))) return noPrize(c);
  const [used] = await db.select().from(winners).where(eq(winners.playId, playId));
  if (used && used.email !== email) return usedWin(c);

  // Counted only now, so that nobody without a win can use up someone's address.
  const allowed =
    (await useLimit(db, `prize-win:${playId}`, LIMITS.prizeEmailsPerWin)).allowed &&
    (await useLimit(db, `prize-email:${email}`, LIMITS.prizeEmailsPerAddress)).allowed;
  if (!allowed) return tooMany(c);

  const token = randomToken();
  const tokenHash = await sha256(token);
  await db.insert(prizeClaims).values({
    tokenHash,
    gameId: win.game.id,
    playId,
    email,
    expiresAt: new Date(now + CLAIM_MS),
  });
  // The part after # is never sent to a server. The page has a button, because mail scanners open
  // every link they see.
  const link = `${siteOrigin(c.env, c.req.url)}/prize#${token}`;
  await c.get('services').email.send(verifyPlayerEmail(email, link, tokenHash));
  return c.json({ ok: true });
});

/** The claim that belongs to the link in an email, while the link still works. */
async function findClaim(c: Context<AppEnv>, db: Db) {
  const body = await readJson(c, prizeTokenSchema);
  if (!body) return null;
  const [found] = await db
    .select({ claim: prizeClaims, game: games })
    .from(prizeClaims)
    .innerJoin(games, eq(games.id, prizeClaims.gameId))
    .where(
      and(
        eq(prizeClaims.tokenHash, await sha256(body.token)),
        gt(prizeClaims.expiresAt, new Date()),
      ),
    );
  return found ?? null;
}
const oldLink = (c: Context) =>
  fail(c, 404, 'not-found', 'This link is too old. Win once more to get a new one!');
const isWinner = (claim: typeof prizeClaims.$inferSelect) =>
  and(eq(winners.gameId, claim.gameId), eq(winners.email, claim.email));

prizes.post('/unlock', async (c) => {
  const db = createDb(c.env.DB);
  const found = await findClaim(c, db);
  if (!found) return oldLink(c);
  const { claim, game } = found;
  const prize = await prizeOf(db, game);
  if (!prize) return noPrize(c);

  const [added] = await db
    .insert(winners)
    .values({
      id: crypto.randomUUID(),
      gameId: game.id,
      email: claim.email,
      playId: claim.playId,
      prizeLabel: prize.label,
      prizeCode: prize.code,
      verifiedAt: new Date(),
    })
    // No target: either this email has a prize already, or this win was used by someone else.
    .onConflictDoNothing()
    .returning();
  const winner = added ?? (await db.select().from(winners).where(isWinner(claim)))[0];
  if (!winner) return usedWin(c);

  const { prizeLabel: label, prizeCode: code } = winner;
  const dataUrl = `${siteOrigin(c.env, c.req.url)}/my-data/${winner.id}`;
  if (added) {
    const message = prizeCodeEmail({ to: winner.email, prize: { label, code }, game, dataUrl });
    // They see all of it on the page too, so a lost email must not hide it.
    await c.get('services').email.send(message).catch(console.error);
  }
  return c.json(
    unlockedPrizeSchema.parse({
      productName: game.config.productName,
      siteUrl: game.siteUrl,
      label,
      code,
      getsNews: winner.newsConsentAt !== null,
      dataUrl,
    }) satisfies UnlockedPrize,
  );
});

// Asked only after the prize is open. So the owner of the address answers, not whoever typed it,
// and the prize does not depend on the answer.
prizes.post('/news', async (c) => {
  const db = createDb(c.env.DB);
  const found = await findClaim(c, db);
  if (!found) return oldLink(c);
  const [winner] = await db
    .update(winners)
    .set({ newsConsentAt: new Date() })
    .where(isWinner(found.claim))
    .returning();
  return winner ? c.json({ ok: true }) : oldLink(c);
});

/** Addresses that nobody proved are kept no longer than their link works. */
export const forgetOldClaims = (db: Db) =>
  db.delete(prizeClaims).where(lte(prizeClaims.expiresAt, new Date()));
