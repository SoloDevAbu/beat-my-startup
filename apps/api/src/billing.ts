import { type Entitlements, LIMITS, plansOfGame, readEntitlements } from '@bms/core';
import { createDb, type Db, games, paymentEvents, users } from '@bms/db';
import {
  type Billing,
  billingSchema,
  type CheckoutRequest,
  checkoutSchema,
  InvalidWebhookError,
} from '@bms/shared';
import { and, eq } from 'drizzle-orm';
import { Hono } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { csrf } from 'hono/csrf';
import { getSession, siteOrigin } from './auth.ts';
import { type AppEnv, fail, readJson } from './context.ts';
import { useLimit } from './rate-limit.ts';
import { isPageBlocked, PAGE_IS_BLOCKED } from './taken-down.ts';

/** What the account has paid for. Without an account, that is nothing. */
export async function loadEntitlements(
  db: Db,
  accountId: string | null,
  now: number,
): Promise<Entitlements> {
  const rows = accountId
    ? await db
        .select({ event: paymentEvents.event })
        .from(paymentEvents)
        .where(eq(paymentEvents.accountId, accountId))
    : [];
  return readEntitlements(
    rows.map((row) => row.event),
    now,
  );
}

/** The only place that gives or takes away paid access. */
export const paymentWebhook = new Hono<AppEnv>().post(
  '/',
  bodyLimit({ maxSize: 256_000 }),
  async (c) => {
    try {
      const { payments } = c.get('services');
      const event = await payments.readWebhook(await c.req.text(), c.req.raw.headers);
      if (event) {
        const db = createDb(c.env.DB);
        await db
          .insert(paymentEvents)
          .values({ id: event.id, accountId: event.accountId, event, receivedAt: new Date() })
          .onConflictDoNothing();
        const [user] = await db.select().from(users).where(eq(users.id, event.accountId));
        if (!user && (event.type === 'pro.active' || event.type === 'launch.paid')) {
          // Someone paid on a page that was still open after they deleted their account.
          console.error(`Payment ${event.id} has no account. Cancel and refund it by hand.`);
        }
      }
    } catch (error) {
      if (!(error instanceof InvalidWebhookError)) throw error;
      return fail(c, 401, 'forbidden', 'This webhook is not signed correctly.');
    }
    return c.json({ ok: true });
  },
);

/** Buying a plan, and seeing what was bought. */
export const billing = new Hono<AppEnv>()
  .use(csrf())
  .use(bodyLimit({ maxSize: 1_000 }))
  .use((c, next) => {
    c.header('cache-control', 'no-store');
    return next();
  });

billing.get('/', async (c) => {
  const session = await getSession(c);
  if (!session) return fail(c, 401, 'not-signed-in', 'Please sign in first.');
  const db = createDb(c.env.DB);
  const [paid, mine] = await Promise.all([
    loadEntitlements(db, session.user.id, Date.now()),
    db
      .select({ id: games.id, slug: games.slug })
      .from(games)
      .where(eq(games.ownerId, session.user.id)),
  ]);
  return c.json(
    billingSchema.parse({
      pro: paid.pro,
      launched: mine.filter((game) => paid.launched.has(game.id)).map((game) => game.slug),
      canManage: paid.customerId !== null,
    }) satisfies Billing,
  );
});

billing.post('/checkout', async (c) => {
  const session = await getSession(c);
  if (!session) return fail(c, 401, 'not-signed-in', 'Sign in to buy a plan.');
  const body = await readJson(c, checkoutSchema);
  if (!body) return fail(c, 400, 'invalid-request', 'We do not know this plan.');

  const { id: accountId, email } = session.user;
  const db = createDb(c.env.DB);
  const { allowed } = await useLimit(db, `checkout:${accountId}`, LIMITS.checkoutsPerAccount);
  if (!allowed) return fail(c, 429, 'rate-limited', 'Too many tries. Please wait an hour.');

  const paid = await loadEntitlements(db, accountId, Date.now());
  // Someone who cancelled Pro may keep one boss going with Launch.
  const canBuy = !paid.pro || (body.plan === 'launch' && paid.pro.state === 'ending');
  if (!canBuy) return fail(c, 409, 'conflict', 'You have Pro, and it includes this already.');

  let purchase: CheckoutRequest['purchase'] = { plan: 'pro' };
  if (body.plan === 'launch') {
    const [game] = await db
      .select()
      .from(games)
      .where(and(eq(games.slug, body.slug), eq(games.ownerId, accountId)));
    if (!game) return fail(c, 404, 'not-found', 'This game does not exist.');
    if (game.status === 'hidden') {
      return fail(c, 403, 'forbidden', 'We took this game down, so it cannot be upgraded.');
    }
    if (await isPageBlocked(db, game)) return fail(c, 403, 'forbidden', PAGE_IS_BLOCKED);
    if (plansOfGame(paid, game.id).includes('launch')) {
      return fail(c, 409, 'conflict', 'This game has Launch already.');
    }
    purchase = { plan: 'launch', gameId: game.id };
  }

  const origin = siteOrigin(c.env, c.req.url);
  const { url } = await c.get('services').payments.createCheckout({
    purchase,
    accountId,
    email,
    successUrl: `${origin}/thanks${body.plan === 'launch' ? `?boss=${body.slug}` : ''}`,
    cancelUrl: body.plan === 'launch' ? `${origin}/edit/${body.slug}` : `${origin}/pricing`,
  });
  return c.json({ url });
});

billing.post('/portal', async (c) => {
  const session = await getSession(c);
  if (!session) return fail(c, 401, 'not-signed-in', 'Please sign in first.');
  const paid = await loadEntitlements(createDb(c.env.DB), session.user.id, Date.now());
  if (!paid.customerId) return fail(c, 404, 'not-found', 'You have no subscription.');
  const origin = siteOrigin(c.env, c.req.url);
  const { url } = await c
    .get('services')
    .payments.createPortal(paid.customerId, `${origin}/dashboard`);
  return c.json({ url });
});
