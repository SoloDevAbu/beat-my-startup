import { createDb, games, prizeClaims, winners } from '@bms/db';
import { and, eq } from 'drizzle-orm';
import { type Context, Hono } from 'hono';
import { html } from 'hono/html';
import { z } from 'zod';
import type { AppEnv } from './context.ts';
import { simplePage } from './simple-page.ts';

async function findWinner(c: Context<AppEnv>) {
  const id = z.uuid().safeParse(c.req.param('id'));
  if (!id.success) return null;
  const [found] = await createDb(c.env.DB)
    .select({ winner: winners, config: games.config })
    .from(winners)
    .innerJoin(games, eq(games.id, winners.gameId))
    .where(eq(winners.id, id.data));
  return found ?? null;
}

const gone = (c: Context) =>
  c.html(simplePage('Nothing saved here', html`<p>We hold no data for this link.</p>`), 404);

/**
 * Where a winner stops the news or deletes their data. The random id in the address is the key,
 * so it works without an account. Mail apps send a POST by themselves for one-click unsubscribe,
 * so a POST without an action means that, and it must work without cookies or an origin.
 */
export const winnerData = new Hono<AppEnv>()
  .use((c, next) => {
    c.header('cache-control', 'no-store');
    return next();
  })
  .get('/:id', async (c) => {
    const found = await findWinner(c);
    if (!found) return gone(c);
    const { productName } = found.config;
    const { newsConsentAt } = found.winner;
    return c.html(
      simplePage(
        'Your data',
        html`<p>
            You won a prize from ${productName}. We keep your email address and the time of your win.
          </p>
          <p>
            ${
              newsConsentAt
                ? `You agreed that ${productName} may send you news.`
                : `${productName} does not get your address.`
            }
          </p>
          <form method="post">
            ${newsConsentAt ? html`<button name="action" value="stop">Stop the news</button>` : ''}
            <button name="action" value="delete">Delete my data</button>
          </form>`,
      ),
    );
  })
  .post('/:id', async (c) => {
    const found = await findWinner(c);
    if (!found) return gone(c);
    const db = createDb(c.env.DB);
    const { id, gameId, email } = found.winner;
    const form = await c.req.parseBody().catch(() => ({}) as Record<string, unknown>);
    if (form.action === 'delete') {
      await db.batch([
        db.delete(winners).where(eq(winners.id, id)),
        db
          .delete(prizeClaims)
          .where(and(eq(prizeClaims.gameId, gameId), eq(prizeClaims.email, email))),
      ]);
      return c.html(
        simplePage(
          'Deleted',
          html`<p>
            We deleted your email address and your prize from ${found.config.productName}. If you won
            prizes in other games, each of them has its own link in its email.
          </p>`,
        ),
      );
    }
    await db.update(winners).set({ newsConsentAt: null }).where(eq(winners.id, id));
    return c.html(
      simplePage(
        'No more news',
        html`<p>
          We took you off the list of ${found.config.productName}. If they saved your address before
          today, use the unsubscribe link in their emails too.
        </p>`,
      ),
    );
  });
