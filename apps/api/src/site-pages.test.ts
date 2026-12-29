import { readFile } from 'node:fs/promises';
import { games } from '@bms/db';
import { SITE_PAGES } from '@bms/shared';
import { sampleBoss } from '@bms/shared/testing';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { createTestApi } from './testing.ts';

let api: Awaited<ReturnType<typeof createTestApi>>;
const get = async (path: string) => {
  const response = await api.browser().request(path);
  expect(response.status, path).toBe(200);
  return { response, text: await response.text() };
};

beforeAll(async () => {
  api = await createTestApi();
  const base = {
    siteUrl: 'https://example.com/',
    siteKey: 'example.com',
    config: sampleBoss,
    createdAt: new Date(),
    updatedAt: new Date(),
  };
  await api.db.insert(games).values([
    { ...base, id: '1', slug: 'official', status: 'published', official: true },
    { ...base, id: '2', slug: 'unofficial', status: 'published' },
    { ...base, id: '3', slug: 'hidden-one', status: 'hidden', official: true },
    { ...base, id: '4', slug: 'draft-one', status: 'draft', official: true },
  ]);
});
afterAll(() => api.dispose());

it.each(Object.entries(SITE_PAGES))('gives %s its own title and preview', async (path, page) => {
  const { response, text } = await get(path);
  expect(text.match(/<title>.*<\/title>/g)).toEqual([`<title>${page.title}</title>`]);
  expect(text).toContain(`<link rel="canonical" href="http://localhost${path}" />`);
  expect(text).toContain('content="http://localhost/preview.png"');
  expect(response.headers.get('x-frame-options')).toBe('SAMEORIGIN');
  // Otherwise the static files answer first, and all of this is skipped once it is deployed.
  const settings = await readFile(new URL('../wrangler.jsonc', import.meta.url), 'utf8');
  expect(settings).toContain(`"${path}"`);
});

it('lists only games that may be found', async () => {
  const { text } = await get('/sitemap.xml');
  expect(text.match(/<loc>.*?<\/loc>/g)).toEqual(
    [
      '/',
      '/featured',
      '/leaderboard',
      '/pricing',
      '/privacy',
      '/terms',
      '/remove',
      '/g/official',
    ].map((path) => `<loc>http://localhost${path}</loc>`),
  );
});

it('keeps robots out of private pages but lets them load preview pictures', async () => {
  const { text } = await get('/robots.txt');
  expect(text).toContain('Allow: /api/games/*/card.png');
  expect(text).toContain('Disallow: /edit/');
  expect(text).toContain('Sitemap: http://localhost/sitemap.xml');
});

it('keeps robots away from a test site', async () => {
  const env = { ...api.env, HIDE_FROM_SEARCH: 'yes' };
  const response = await api.app.request('http://localhost/robots.txt', {}, env);
  expect(await response.text()).toBe('User-agent: *\nDisallow: /\n');
});
