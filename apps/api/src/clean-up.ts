import { type Db, games, rateLimits, sessions, verifications } from '@bms/db';
import { and, eq, isNull, lte } from 'drizzle-orm';
import { COOKIE_DAYS } from './maker.ts';
import { forgetOldClaims } from './prizes.ts';

/** Runs every night, and deletes what the privacy page says we do not keep. */
export async function cleanUp(db: Db) {
  const now = new Date();
  await forgetOldClaims(db);
  await db.delete(rateLimits).where(lte(rateLimits.expiresAt, now));
  // They hold network addresses and emails, and are of no use once expired.
  await db.delete(sessions).where(lte(sessions.expiresAt, now));
  await db.delete(verifications).where(lte(verifications.expiresAt, now));
  await db
    .delete(games)
    .where(
      and(
        eq(games.status, 'draft'),
        isNull(games.ownerId),
        lte(games.updatedAt, new Date(now.getTime() - COOKIE_DAYS * 86_400_000)),
      ),
    );
}
