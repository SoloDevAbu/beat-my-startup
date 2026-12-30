import { gameWords } from '@bms/shared';
import { Hono } from 'hono';
import { createMiddleware } from 'hono/factory';
import { html } from 'hono/html';
import type { AppEnv } from './context.ts';
import { logError } from './log.ts';
import { gamePreloads } from './preloads.ts';
import { fillPage, findGameAndFeatures, gameStart, webApp } from './public-games.ts';
import { EMBED_POLICY } from './security-policy.ts';
import { simplePage } from './simple-page.ts';

/** Lets other sites show these pages in a frame, and no others. */
export const embedHeaders = createMiddleware(async (c, next) => {
  await next();
  c.res.headers.delete('x-frame-options');
  c.res.headers.set('content-security-policy', EMBED_POLICY);
  c.res.headers.set('cross-origin-resource-policy', 'cross-origin');
  c.res.headers.set('x-robots-tag', 'noindex');
});

/** The game at /embed/:slug, for the site of its maker. */
export const embedPages = new Hono<AppEnv>()
  .get('/:slug', async (c) => {
    const [found, app] = await Promise.all([
      findGameAndFeatures(c, c.req.param('slug')),
      webApp(c),
    ]);
    if (!found) return c.html(simplePage('No game here', ''), 404);
    const { shown, features } = found;
    const words = gameWords(shown.config);
    if (!features.has('embed')) {
      const link = html`<p>
      <a href="/g/${shown.slug}" target="_blank">${words.verb} ${words.name}</a>
    </p>`;
      return c.html(simplePage('This game is waiting elsewhere', link), 403);
    }
    const head = await html`<title>${words.name} | Beat My Startup</title>`;
    c.header('cache-control', 'no-cache');
    return c.html(fillPage(app, [head, gamePreloads(app, shown)], await gameStart(shown)));
  })
  .get('/:slug/', (c) => c.redirect(`/embed/${encodeURIComponent(c.req.param('slug'))}`, 301))
  .get('*', (c) => c.html(simplePage('No game here', ''), 404))
  // Visitors of the maker's site see this, so it must not be the JSON that the API answers with.
  .onError((error, c) => {
    logError(error);
    return c.html(
      simplePage('The game is taking a nap', html`<p>Please try again later.</p>`),
      500,
    );
  });
