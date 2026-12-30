import { Hono } from 'hono';
import { type AppEnv, fail } from './context.ts';

/**
 * The built scripts, styles and fonts. Their names change with their content, so a browser may keep
 * them for good. The file server answers a missing file with the home page. A browser would then keep
 * that page under the name of the file, and the site would stay broken for it. This can happen while
 * a new version goes online, so a missing file is an error here.
 */
export const assetFiles = new Hono<AppEnv>().get('*', async (c) => {
  // With the headers of the visitor, so that an unchanged file is not sent again.
  const file = await c.env.ASSETS.fetch(new Request(c.req.url, { headers: c.req.raw.headers }));
  const isPage = file.headers.get('content-type')?.startsWith('text/html');
  if ((!file.ok && file.status !== 304) || isPage) {
    await file.body?.cancel();
    c.header('cache-control', 'no-store');
    return fail(c, 404, 'not-found', 'There is nothing here.');
  }
  const answer = new Response(file.body, file);
  answer.headers.set('cache-control', 'public, max-age=31536000, immutable');
  return answer;
});
