import { type Me, SITE_PAGES } from '@bms/shared';
import { Hono } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { csrf } from 'hono/csrf';
import { HTTPException } from 'hono/http-exception';
import { secureHeaders } from 'hono/secure-headers';
import { account } from './account.ts';
import { admin } from './admin.ts';
import { assetFiles } from './assets.ts';
import { authRoutes, createAuth, getSession, googleIsSetUp } from './auth.ts';
import { billing, paymentWebhook } from './billing.ts';
import { type AppEnv, fail } from './context.ts';
import { createGame } from './create-game.ts';
import { devInbox } from './dev-inbox.ts';
import { devPayments } from './dev-payments.ts';
import { devSites } from './dev-sites.ts';
import { embedHeaders, embedPages } from './embed.ts';
import { logError } from './log.ts';
import { myGames } from './my-games.ts';
import { playRoutes } from './plays.ts';
import { prizes } from './prizes.ts';
import { gamePages, publicGames } from './public-games.ts';
import { removals } from './removals.ts';
import { playNames } from './scores.ts';
import { PAGE_POLICY } from './security-policy.ts';
import type { Env, Services } from './services.ts';
import { sitePages } from './site-pages.ts';
import { weekly, weeklyPages } from './weekly.ts';
import { winnerData } from './winner-data.ts';

/** `getServices` is a parameter so that tests can pass and inspect their own fakes. */
export function createApp(getServices: (env: Env) => Services) {
  const app = new Hono<AppEnv>();
  // Some chat apps show the preview picture straight from here, inside their own page. The first
  // rule is applied last, so it wins over the general one below.
  app.use(
    '/api/games/:slug/card.png',
    secureHeaders({ crossOriginResourcePolicy: 'cross-origin' }),
  );
  // The same rule as the other pages, so that a startup can see which visitors we sent.
  for (const path of ['/g/*', ...Object.keys(SITE_PAGES)]) {
    app.use(path, secureHeaders({ referrerPolicy: 'strict-origin-when-cross-origin' }));
  }
  app.use('/embed/*', embedHeaders);
  app.use(secureHeaders());
  app.use(async (c, next) => {
    await next();
    c.res.headers.set('content-security-policy', PAGE_POLICY);
  });
  // Before the services, because these are only files.
  app.route('/assets', assetFiles);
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

  app.route('/api/auth', authRoutes);
  app.route('/api/dev/inbox', devInbox);

  app.route('/api/dev/sites', devSites);
  app.route(
    '/api/dev/payments',
    devPayments((request, env) => app.fetch(request, env)),
  );

  app.route('/api/my/games', myGames);
  app.route('/api/my/billing', billing);
  app.route('/api/prizes', prizes);
  app.route('/my-data', winnerData);
  app.route('/api/my/account', account);
  app.route('/api/webhooks/payments', paymentWebhook);
  app.route('/api/plays/name', playNames);
  app.route('/api/admin', admin);
  app.route('/api/removals', removals);
  app.route('/api', playRoutes);

  app.get('/api/me', async (c) => {
    const session = await getSession(c);
    c.header('cache-control', 'no-store');
    return c.json({
      user: session && { email: session.user.email, name: session.user.name },
      googleSignIn: googleIsSetUp(c.env),
    } satisfies Me);
  });

  app.post('/api/games', csrf(), bodyLimit({ maxSize: 8_000 }), createGame);
  app.route('/api/games', publicGames);
  app.route('/g', gamePages);
  app.route('/G', gamePages);
  app.route('/api/weekly', weekly);
  app.route('/', weeklyPages);
  app.route('/embed', embedPages);
  app.route('/', sitePages);

  app.notFound((c) => fail(c, 404, 'not-found', 'There is nothing here.'));
  app.onError((error, c) => {
    // Thrown by Hono's own checks: a request from another site, or one that is too large.
    if (error instanceof HTTPException && error.status < 500) {
      return fail(c, error.status, 'invalid-request', 'This request was refused.');
    }
    logError(error);
    return fail(c, 500, 'internal', 'Something went wrong. Please try again.');
  });
  return app;
}
