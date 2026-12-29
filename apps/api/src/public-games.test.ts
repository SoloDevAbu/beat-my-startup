import { games } from '@bms/db';
import { publicGameSchema } from '@bms/shared';
import { sampleBoss } from '@bms/shared/testing';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { createTestApi } from './testing.ts';

let api: Awaited<ReturnType<typeof createTestApi>>;
const get = (path: string) => api.browser().request(path);
const NASTY = '</script><b>"$&\'';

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
    { ...base, id: '1', slug: 'official', status: 'published', official: true, revision: 4 },
    { ...base, id: '2', slug: 'unofficial', status: 'published' },
    { ...base, id: '3', slug: 'removed', status: 'hidden' },
    { ...base, id: '4', slug: 'unfinished', status: 'draft' },
    {
      ...base,
      id: '5',
      slug: 'nasty',
      status: 'published',
      config: { ...sampleBoss, bossName: NASTY, introLine: NASTY },
    },
  ]);
});
afterAll(() => api.dispose());

const meta = (page: string, name: string) =>
  new RegExp(`<meta (?:name|property)="${name}" content="([^"]*)"`).exec(page)?.[1];

it('gives an official game a full preview and lets search engines list it', async () => {
  const response = await get('/g/official');
  const page = await response.text();
  expect(response.status).toBe(200);
  expect(response.headers.get('x-robots-tag')).toBeNull();
  expect(response.headers.get('referrer-policy')).toBe('strict-origin-when-cross-origin');
  expect(page).not.toContain('noindex');
  expect(page.match(/<title>/g)).toHaveLength(1);
  expect(page).toContain('<title>Can you beat The Deadline? | Beat My Startup</title>');
  expect(meta(page, 'og:url')).toBe('http://localhost/g/official');
  expect(meta(page, 'og:image')).toBe('http://localhost/api/games/official/card.png?v=4');
  expect(meta(page, 'twitter:card')).toBe('summary_large_image');
  expect(page).toContain('<script type="module"');
});

it('labels an unofficial game and keeps it out of search engines', async () => {
  const response = await get('/g/unofficial');
  const page = await response.text();
  expect(response.headers.get('x-robots-tag')).toBe('noindex');
  expect(meta(page, 'robots')).toBe('noindex');
  expect(page).toContain('Unofficial');
  expect(meta(page, 'og:description')).toContain('Taskly (unofficial)');
  const picture = await get('/api/games/unofficial/card.png');
  expect(picture.headers.get('x-robots-tag')).toBe('noindex');
});

it('hands the game to the web app', async () => {
  const page = await (await get('/g/official')).text();
  const json = /<script type="application\/json" id="game-data">(.*?)<\/script>/s.exec(page)?.[1];
  const fromApi = await (await get('/api/games/official')).json();
  expect(publicGameSchema.strict().parse(JSON.parse(json ?? ''))).toEqual(fromApi);
});

it('never lets the text of a boss become part of the page', async () => {
  const page = await (await get('/g/nasty')).text();
  expect(page).not.toContain('</script><b>');
  expect(page).not.toContain('<b>');
  const json = /id="game-data">(.*?)<\/script>/s.exec(page)?.[1];
  expect(JSON.parse(json ?? '').config.bossName).toBe(NASTY);
});

it.each(['missing', 'removed', 'unfinished', 'official/x', 'NOT%20A%20SLUG'])(
  'shows nothing about the game "%s"',
  async (slug) => {
    const response = await get(`/g/${slug}`);
    const page = await response.text();
    expect(response.status).toBe(404);
    expect(response.headers.get('x-robots-tag')).toBe('noindex');
    expect(page).toContain('No game here');
    expect(page).not.toContain('The Deadline');
    expect((await get(`/api/games/${slug}/card.png`)).status).toBe(404);
  },
);

it('repairs a link that ends in a slash', async () => {
  const response = await get('/g/official/');
  expect([response.status, response.headers.get('location')]).toEqual([301, '/g/official']);
});

it('still loads the web app when the database fails', async () => {
  const DB = {
    prepare: () => {
      throw new Error('Test: the database is down');
    },
  };
  const env = { ...api.env, DB: DB as unknown as D1Database };
  const response = await api.app.request('http://localhost/g/official', {}, env);
  expect(response.status).toBe(500);
  expect(await response.text()).toContain('<script type="module"');
});

it('uses the address of the site in links, not the address of the request', async () => {
  const env = {
    ...api.env,
    SERVICES: 'real',
    APP_ORIGIN: 'https://bms.example',
    BETTER_AUTH_SECRET: 'x'.repeat(32),
  };
  const response = await api.app.request('https://other.example/g/official', {}, env);
  const page = await response.text();
  expect(meta(page, 'og:url')).toBe('https://bms.example/g/official');
  expect(meta(page, 'og:image')).toMatch(/^https:\/\/bms\.example\/api\//);

  const picture = async (origin: string, settings: typeof api.env) => {
    const card = await api.app.request(`${origin}/api/games/official/card.png`, {}, settings);
    return Buffer.from(await card.arrayBuffer()).toString('base64');
  };
  const right = await picture('https://bms.example', env);
  expect(await picture('https://other.example', env)).toBe(right);
  expect(await picture('https://other.example', api.env)).not.toBe(right);
});

it.each(['/g/OFFICIAL', '/G/OFFICIAL', '/G/Official'])('finds a game at %s', async (path) => {
  const response = await get(path);
  expect([response.status, response.headers.get('location')]).toEqual([301, '/g/official']);
});

it('serves the preview picture to other sites', async () => {
  const response = await get('/api/games/official/card.png');
  expect(response.status).toBe(200);
  expect(response.headers.get('content-type')).toBe('image/png');
  expect(response.headers.get('cross-origin-resource-policy')).toBe('cross-origin');
  expect((await get('/api/games/official')).headers.get('cross-origin-resource-policy')).toBe(
    'same-origin',
  );
});
