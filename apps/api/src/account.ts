import { createDb, games, prizeClaims, prizes, users, verifications, winners } from '@bms/db';
import { and, eq, inArray, sql } from 'drizzle-orm';
import { Hono } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { csrf } from 'hono/csrf';
import { getSession } from './auth.ts';
import { loadEntitlements } from './billing.ts';
import { type AppEnv, fail } from './context.ts';

/** DELETE /api/my/account. Removes the maker, their logins, games and stats for good. */
export const account = new Hono<AppEnv>()
  .use(csrf())
  .use(bodyLimit({ maxSize: 1_000 }))
  .delete('/', async (c) => {
    const session = await getSession(c);
    if (!session) return fail(c, 401, 'not-signed-in', 'Please sign in first.');
    const { id, email } = session.user;
    const db = createDb(c.env.DB);
    // The payment service would go on charging someone who can no longer sign in to cancel.
    const { renews } = await loadEntitlements(db, id, Date.now());
    if (renews) {
      return fail(
        c,
        409,
        'conflict',
        'Please cancel Pro first, so that you are not charged again.',
      );
    }
    const takenDown = and(eq(games.ownerId, id), eq(games.status, 'hidden'));
    const ofTakenDown = db.select({ id: games.id }).from(games).where(takenDown);
    await db.batch([
      // A boss that we took down must stay down, so it is kept, but without its maker, its prize and
      // the emails of its players. This comes first, because it looks for the maker's games.
      db.delete(prizes).where(inArray(prizes.gameId, ofTakenDown)),
      db.delete(prizeClaims).where(inArray(prizeClaims.gameId, ofTakenDown)),
      db.delete(winners).where(inArray(winners.gameId, ofTakenDown)),
      db.update(games).set({ ownerId: null, makerKeyHash: null }).where(takenDown),
      // Login links that were not opened yet hold the email address.
      db
        .delete(verifications)
        .where(
          sql`instr(lower(${verifications.value}), ${`"email":${JSON.stringify(email)}`}) > 0`,
        ),
      // The database deletes everything else that belongs to the user.
      db.delete(users).where(eq(users.id, id)),
    ]);
    return c.json({ ok: true });
  });
