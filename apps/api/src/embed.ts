import { Hono } from 'hono';
import { createMiddleware } from 'hono/factory';
import { html } from 'hono/html';
import type { AppEnv } from './context.ts';
import { logError } from './log.ts';
import { fillPage, findGameAndFeatures, gameStart, webApp } from './public-games.ts';
import { simplePage } from './simple-page.ts';

/**
 * Lets other sites show these pages in a frame, and no others. The sandbox is also in the code that
 * makers copy, but it is repeated here because they can remove it there. It keeps the game from
 * moving the page around it to another address. `allow-same-origin` means our own origin, which
 * the game needs to load its files. It gives no access to the site around the frame.
 */
export const embedHeaders = createMiddleware(async (c, next) => {
  await next();
  c.res.headers.delete('x-frame-options');
  c.res.headers.set(
    'content-security-policy',
    'sandbox allow-scripts allow-same-origin allow-forms allow-popups allow-popups-to-escape-sandbox allow-downloads',
  );
  c.res.headers.set('cross-origin-resource-policy', 'cross-origin');
  c.res.headers.set('x-robots-tag', 'noindex');
});

/** The game at /embed/:slug, for the site of its maker. */
export const embedPages = new Hono<AppEnv>()
  .get('/:slug', async (c) => {
    const found = await findGameAndFeatures(c, c.req.param('slug'));
    if (!found) return c.html(simplePage('No boss here', ''), 404);
    const { shown, features } = found;
    if (!features.has('embed')) {
      const link = html`<p>
      <a href="/g/${shown.slug}" target="_blank">Fight ${shown.config.bossName}</a>
    </p>`;
      return c.html(simplePage('This boss is waiting elsewhere', link), 403);
    }
    const head = await html`<title>${shown.config.bossName} | Beat My Startup</title>`;
    c.header('cache-control', 'no-cache');
    return c.html(fillPage(await webApp(c), head, await gameStart(shown)));
  })
  .get('/:slug/', (c) => c.redirect(`/embed/${encodeURIComponent(c.req.param('slug'))}`, 301))
  .get('*', (c) => c.html(simplePage('No boss here', ''), 404))
  // Visitors of the maker's site see this, so it must not be the JSON that the API answers with.
  .onError((error, c) => {
    logError(error);
    return c.html(
      simplePage('The boss is taking a nap', html`<p>Please try again later.</p>`),
      500,
    );
  });
