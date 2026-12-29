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
  const samePage = sql`instr(${`${key}?`}, lower(${games.siteKey}) || '?') = 1`;
  return (await db.$count(games, and(eq(games.status, 'hidden'), samePage))) > 0;
}
