import { type Db, games } from '@bms/db';
import { and, eq, sql } from 'drizzle-orm';

export const PAGE_IS_BLOCKED =
  'We took down a boss about this page. Prove that the site is yours first.';

/**
 * Otherwise anyone could publish the same boss again after we took it down. The same page with a query
 * or in other letters counts too, but not the whole host, because it may have unrelated products.
 */
export async function isPageBlocked(db: Db, game: { siteKey: string; official: boolean }) {
  if (game.official) return false;
  const key = game.siteKey.toLowerCase();
  // A home page stays the same page with any query. Deeper pages, such as /watch?v=1, may not.
  const hidden = sql`CASE WHEN instr(${games.siteKey}, '/') = 0 AND instr(${games.siteKey}, '?') > 0
    THEN substr(${games.siteKey}, 1, instr(${games.siteKey}, '?') - 1) ELSE ${games.siteKey} END`;
  const samePage = sql`instr(${`${key}?`}, lower(${hidden}) || '?') = 1`;
  return (await db.$count(games, and(eq(games.status, 'hidden'), samePage))) > 0;
}
