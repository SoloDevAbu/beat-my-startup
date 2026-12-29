import { findUnsafeText } from '@bms/ai';
import { gameFeatures, plansOfGame } from '@bms/core';
import { createDb, prizes, winners } from '@bms/db';
import { type MyPrize, myPrizeSchema, prizeSchema } from '@bms/shared';
import { and, asc, count, eq, isNotNull } from 'drizzle-orm';
import { type Context, Hono } from 'hono';
import { loadEntitlements } from './billing.ts';
import { type AppEnv, fail, readJson, refuseText } from './context.ts';

/** Mounted in `my-games.ts`, behind the check that the game belongs to the maker. */
export const myPrize = new Hono<AppEnv>();

const featuresOf = async (c: Context<AppEnv>) => {
  const { id, ownerId } = c.get('game');
  const paid = await loadEntitlements(createDb(c.env.DB), ownerId, Date.now());
  return gameFeatures(plansOfGame(paid, id));
};

async function answer(c: Context<AppEnv>) {
  const db = createDb(c.env.DB);
  const { id } = c.get('game');
  const [[prize], [total]] = await db.batch([
    db.select({ label: prizes.label, code: prizes.code }).from(prizes).where(eq(prizes.gameId, id)),
    db
      .select({ winners: count(), subscribers: count(winners.newsConsentAt) })
      .from(winners)
      .where(eq(winners.gameId, id)),
  ]);
  return c.json(myPrizeSchema.parse({ prize: prize ?? null, ...total }) satisfies MyPrize);
}

myPrize.get('/:slug/prize', answer);

myPrize.put('/:slug/prize', async (c) => {
  const prize = await readJson(c, prizeSchema);
  if (!prize) return fail(c, 400, 'invalid-request', 'The prize or its code is not valid.');
  if (!(await featuresOf(c)).has('prize-code')) {
    return fail(c, 403, 'plan-required', 'Prizes need Launch or Pro.');
  }
  const { id, official, config, siteKey } = c.get('game');
  if (!official) {
    return fail(c, 403, 'domain-not-verified', 'First prove that this is your site.');
  }
  const unsafe = findUnsafeText(config, siteKey, [prize.label]);
  if (unsafe !== null) return refuseText(c, unsafe);
  await createDb(c.env.DB)
    .insert(prizes)
    .values({ gameId: id, ...prize })
    .onConflictDoUpdate({ target: prizes.gameId, set: prize });
  return answer(c);
});

myPrize.delete('/:slug/prize', async (c) => {
  await createDb(c.env.DB)
    .delete(prizes)
    .where(eq(prizes.gameId, c.get('game').id));
  return answer(c);
});

myPrize.get('/:slug/emails.csv', async (c) => {
  if (!(await featuresOf(c)).has('csv-export')) {
    return fail(c, 403, 'plan-required', 'The list needs Launch or Pro.');
  }
  const { id, slug } = c.get('game');
  const rows = await createDb(c.env.DB)
    .select()
    .from(winners)
    .where(and(eq(winners.gameId, id), isNotNull(winners.newsConsentAt)))
    .orderBy(asc(winners.newsConsentAt));
  // `claimPrizeSchema` allows no address that a spreadsheet would read as a formula.
  const lines = rows.map((row) => `"${row.email}",${row.newsConsentAt?.toISOString()}`);
  c.header('content-type', 'text/csv; charset=utf-8');
  c.header('content-disposition', `attachment; filename="${slug}-emails.csv"`);
  return c.body(['email,agreed_at', ...lines, ''].join('\r\n'));
});
