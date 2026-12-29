import { gameFeatures, plansOfGame } from '@bms/core';
import { createDb, games } from '@bms/db';
import { type Me, publicGameSchema, slugSchema } from '@bms/shared';
import { and, eq } from 'drizzle-orm';
import { Hono } from 'hono';
import { HTTPException } from 'hono/http-exception';
import { secureHeaders } from 'hono/secure-headers';
import { createAuth, getSession, googleIsSetUp } from './auth.ts';
import { billing, loadEntitlements, paymentWebhook } from './billing.ts';
import { type AppEnv, fail } from './context.ts';
import { devInbox } from './dev-inbox.ts';
import { devPayments } from './dev-payments.ts';
import { myGames } from './my-games.ts';
import type { Env, Services } from './services.ts';

/** `getServices` is a parameter so that tests can pass and inspect their own fakes. */
export function createApp(getServices: (env: Env) => Services) {
  const app = new Hono<AppEnv>();
  app.use(secureHeaders());
  app.use(async (c, next) => {
    const services = getServices(c.env);
    c.set('services', services);
    c.set('auth', createAuth(c.env, services, c.req.url));
    await next();
  });

  app.get('/api/health', async (c) => {
    await c.env.DB.prepare('SELECT 1 FROM games LIMIT 1').run();
    return c.json({ ok: true });
  });

  app.on(['GET', 'POST'], '/api/auth/*', (c) => c.get('auth').handler(c.req.raw));
  app.route('/api/dev/inbox', devInbox);

  app.route(
    '/api/dev/payments',
    devPayments((request, env) => app.fetch(request, env)),
  );

  app.route('/api/my/games', myGames);
  app.route('/api/my/billing', billing);
  app.route('/api/webhooks/payments', paymentWebhook);

  app.get('/api/me', async (c) => {
    const session = await getSession(c);
    c.header('cache-control', 'no-store');
    return c.json({
      user: session && { email: session.user.email, name: session.user.name },
      googleSignIn: googleIsSetUp(c.env),
    } satisfies Me);
  });

  app.get('/api/games/:slug', async (c) => {
    const slug = slugSchema.safeParse(c.req.param('slug'));
    const notFound = () => fail(c, 404, 'not-found', 'This game does not exist.');
    if (!slug.success) return notFound();

    const db = createDb(c.env.DB);
    const [game] = await db
      .select()
      .from(games)
      .where(and(eq(games.slug, slug.data), eq(games.status, 'published')));
    if (!game) return notFound();

    const now = Date.now();
    const plans = plansOfGame(await loadEntitlements(db, game.ownerId, now), game.id);
    return c.json(
      publicGameSchema.parse({
        ...game,
        sponsored: game.sponsoredUntil !== null && game.sponsoredUntil.getTime() > now,
        showBranding: !gameFeatures(plans).has('no-branding'),
        // Prizes do not exist yet.
        hasPrize: false,
        collectsEmail: false,
      }),
    );
  });

  app.notFound((c) => fail(c, 404, 'not-found', 'There is nothing here.'));
  app.onError((error, c) => {
    // Thrown by Hono's own checks: a request from another site, or one that is too large.
    if (error instanceof HTTPException && error.status < 500) {
      return fail(c, error.status, 'invalid-request', 'This request was refused.');
    }
    console.error(error);
    return fail(c, 500, 'internal', 'Something went wrong. Please try again.');
  });
  return app;
}
