import { type Db, rateLimits } from '@bms/db';
import { lte, sql } from 'drizzle-orm';
import { sha256 } from './hash.ts';

export interface Limit {
  max: number;
  windowSeconds: number;
}

/**
 * Counts one use of `key` and says whether it is allowed. The window starts with the first use.
 * Counting is a single statement, so requests at the same moment cannot slip through together.
 */
export async function useLimit(db: Db, key: string, { max, windowSeconds }: Limit) {
  const now = Date.now();
  const end = now + windowSeconds * 1_000;
  const [row] = await db
    .insert(rateLimits)
    .values({ key: await sha256(key), count: 1, expiresAt: new Date(end) })
    .onConflictDoUpdate({
      target: rateLimits.key,
      set: {
        count: sql`CASE WHEN ${rateLimits.expiresAt} <= ${now} THEN 1 ELSE ${rateLimits.count} + 1 END`,
        expiresAt: sql`CASE WHEN ${rateLimits.expiresAt} <= ${now} THEN ${end} ELSE ${rateLimits.expiresAt} END`,
      },
    })
    .returning();
  if (!row) throw new Error('The rate limit was not saved');
  if (row.count === 1) await db.delete(rateLimits).where(lte(rateLimits.expiresAt, new Date(now)));

  const allowed = row.count <= max;
  const secondsLeft = Math.max(1, Math.ceil((row.expiresAt.getTime() - now) / 1_000));
  return { allowed, retryAfter: allowed ? null : secondsLeft };
}
