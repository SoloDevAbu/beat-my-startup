import { createDb, games } from '@bms/db';
import { SITE_PAGES } from '@bms/shared';
import { and, desc, eq } from 'drizzle-orm';
import { type Context, Hono } from 'hono';
import { html } from 'hono/html';
import { siteOrigin } from './auth.ts';
import type { AppEnv } from './context.ts';
import { fillPage, webApp } from './public-games.ts';

/** The most that one sitemap may hold is 50,000. Fewer keep this request cheap. */
const MAX_GAMES = 5_000;

/** One of `SITE_PAGES` with its title and preview. `content` is plain HTML that needs no scripts. */
export async function showSitePage(
  c: Context<AppEnv>,
  path: string,
  content: ReturnType<typeof html> | '' = '',
) {
  const page = SITE_PAGES[path];
  if (!page) throw new Error(`${path} is not in SITE_PAGES`);
  const { title, description } = page;
  const at = (to: string) => new URL(to, siteOrigin(c.env, c.req.url)).href;
  const head = await html`<title>${title}</title>
    <meta name="description" content="${description}" />
    <link rel="canonical" href="${at(path)}" />
    <meta property="og:type" content="website" />
    <meta property="og:site_name" content="Beat My Startup" />
    <meta property="og:url" content="${at(path)}" />
    <meta property="og:title" content="${title}" />
    <meta property="og:description" content="${description}" />
    <meta property="og:image" content="${at('/preview.png')}" />
    <meta property="og:image:width" content="1200" />
    <meta property="og:image:height" content="630" />
    <meta property="og:image:alt" content="A pixel-art boss under its health bar" />
    <meta name="twitter:card" content="summary_large_image" />`;
  // Shown until the web app has loaded.
  const [heading] = title.split(' | ');
  const start = await html`<main class="page">
      <h1>${heading}</h1>
      <p>${description}</p>
      ${content}
    </main>`;
  c.header('cache-control', 'no-cache');
  return c.html(fillPage(await webApp(c), [head], start));
}

/** What search engines and shared links need: a title and preview for each page, and a sitemap. */
export const sitePages = new Hono<AppEnv>();

for (const path of Object.keys(SITE_PAGES)) sitePages.get(path, (c) => showSitePage(c, path));

sitePages.get('/robots.txt', (c) => {
  if (c.env.HIDE_FROM_SEARCH) return c.text('User-agent: *\nDisallow: /\n');
  const sitemap = new URL('/sitemap.xml', siteOrigin(c.env, c.req.url)).href;
  // Social networks obey this file too, and they need the preview pictures.
  return c.text(`User-agent: *
Allow: /api/games/*/card.png
Disallow: /api/
Disallow: /edit/
Disallow: /dashboard
Disallow: /login
Disallow: /thanks

Sitemap: ${sitemap}
`);
});

sitePages.get('/sitemap.xml', async (c) => {
  // Unofficial games ask search engines to stay away, so they do not belong here.
  const listed = await createDb(c.env.DB)
    .select({ slug: games.slug, updatedAt: games.updatedAt })
    .from(games)
    .where(and(eq(games.status, 'published'), eq(games.official, true)))
    .orderBy(desc(games.updatedAt))
    .limit(MAX_GAMES);
  const origin = siteOrigin(c.env, c.req.url);
  // Neither kind of address can hold a character that XML treats as special.
  const urls = [
    ...Object.keys(SITE_PAGES).map((path) => `<url><loc>${new URL(path, origin).href}</loc></url>`),
    ...listed.map(
      ({ slug, updatedAt }) =>
        `<url><loc>${new URL(`/g/${slug}`, origin).href}</loc><lastmod>${updatedAt.toISOString()}</lastmod></url>`,
    ),
  ];
  c.header('content-type', 'application/xml; charset=utf-8');
  c.header('cache-control', 'public, max-age=3600');
  return c.body(
    `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.join('\n')}\n</urlset>\n`,
  );
});
