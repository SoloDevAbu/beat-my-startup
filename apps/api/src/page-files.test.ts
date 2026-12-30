import { readFile } from 'node:fs/promises';
import { games, plays } from '@bms/db';
import { DEMO_MERGES } from '@bms/shared/demo-merges';
import { sampleBoss } from '@bms/shared/testing';
import { eq } from 'drizzle-orm';
import { afterAll, afterEach, beforeAll, expect, it, vi } from 'vitest';
import * as card from './card/card.ts';
import { createTestApi } from './testing.ts';

/** The page as the build makes it, and a file server that answers a missing file with the page. */
const SCRIPT = 'console.log(1)';
const ENGINES = { boss: ['/assets/boss.js', '/assets/both.js'], merge: ['/assets/merge.js'] };
let api: Awaited<ReturnType<typeof createTestApi>>;

beforeAll(async () => {
  const source = await readFile(new URL('../../web/index.html', import.meta.url), 'utf8');
  const page = source.replace('</head>', `<!--engines ${JSON.stringify(ENGINES)}--></head>`);
  const fetch = async (file: URL | Request) => {
    const url = new URL(file instanceof Request ? file.url : file);
    if (url.pathname !== '/assets/app-abc.js') {
      return new Response(page, { headers: { 'content-type': 'text/html; charset=utf-8' } });
    }
    const known = file instanceof Request && file.headers.get('if-none-match') === '"1"';
    const headers = { 'content-type': 'text/javascript', etag: '"1"' };
    return known ? new Response(null, { status: 304, headers }) : new Response(SCRIPT, { headers });
  };
  api = await createTestApi({ ASSETS: { fetch } });
  const base = {
    siteUrl: 'https://example.com/',
    siteKey: 'example.com',
    status: 'published' as const,
    createdAt: new Date(),
    updatedAt: new Date(),
  };
  await api.db.insert(games).values([
    { ...base, id: crypto.randomUUID(), slug: 'boss', config: sampleBoss },
    { ...base, id: crypto.randomUUID(), slug: 'puzzle', config: DEMO_MERGES.music.config },
  ]);
});
afterAll(() => api.dispose());
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});
const get = (path: string) => api.browser().request(path);

it('lets browsers keep a built file for good', async () => {
  const response = await get('/assets/app-abc.js');
  expect(await response.text()).toBe(SCRIPT);
  expect(response.headers.get('cache-control')).toBe('public, max-age=31536000, immutable');
  const again = await api.app.request(
    'http://localhost/assets/app-abc.js',
    { headers: { 'if-none-match': '"1"' } },
    api.env,
  );
  expect(again.status).toBe(304);
});

it('never lets a browser keep a page under the name of a missing file', async () => {
  const response = await get('/assets/app-old.js');
  expect(response.status).toBe(404);
  expect(response.headers.get('cache-control')).toBe('no-store');
});

it('names the engine of a game in its page, and only that one', async () => {
  const link = (file: string) => `<link rel="modulepreload" href="${file}"`;
  const boss = await (await get('/g/boss')).text();
  for (const file of ENGINES.boss) expect(boss).toContain(link(file));
  expect(boss).not.toContain(link('/assets/merge.js'));
  const puzzle = await (await get('/g/puzzle')).text();
  expect(puzzle).toContain(link('/assets/merge.js'));
  expect(puzzle).not.toContain(link('/assets/boss.js'));
  expect(await (await get('/pricing')).text()).not.toContain('modulepreload');
});

it('asks the database once for a game page', async () => {
  const { DB } = api.env;
  const trips = { batch: 0, prepare: 0 };
  const counted = {
    prepare: (query: string) => {
      trips.prepare++;
      return DB.prepare(query);
    },
    batch: (list: D1PreparedStatement[]) => {
      trips.batch++;
      return DB.batch(list);
    },
  } as D1Database;
  const page = await api.app.request('http://localhost/g/boss', {}, { ...api.env, DB: counted });
  expect(page.status).toBe(200);
  expect(trips).toEqual({ batch: 1, prepare: 3 });
});

/** Cloudflare's cache, as far as we use it. */
function stubCache() {
  const kept = new Map<string, Response>();
  const cache = {
    match: vi.fn(async (key: URL) => kept.get(key.href)?.clone()),
    put: vi.fn(async (key: URL, response: Response) => void kept.set(key.href, response)),
  };
  vi.stubGlobal('caches', { default: cache });
  return cache;
}

it('draws a preview picture once, and again when anything on it changes', async () => {
  stubCache();
  const draw = vi.spyOn(card, 'drawCard');
  const picture = async (path = '/api/games/boss/card.png') => {
    const response = await get(path);
    expect(response.headers.get('content-type')).toBe('image/png');
    expect(response.headers.get('cache-control')).toBe('public, max-age=300');
    return new Uint8Array(await response.arrayBuffer());
  };
  const first = await picture();
  expect(await picture()).toEqual(first);
  // What a visitor adds to the address does not matter.
  await picture('/api/games/boss/card.png?v=99&play=unknown');
  expect(draw).toHaveBeenCalledTimes(1);

  const shareId = crypto.randomUUID();
  const [game] = await api.db.select().from(games).where(eq(games.slug, 'boss'));
  await api.db.insert(plays).values({
    id: crypto.randomUUID(),
    shareId,
    gameId: game?.id ?? '',
    revision: 1,
    outcome: 'win',
    score: 7_000,
    durationMs: 40_000,
    accepted: true,
    createdAt: new Date(),
  });
  expect(await picture(`/api/games/boss/card.png?play=${shareId}`)).not.toEqual(first);
  await api.db
    .update(games)
    .set({ config: { ...sampleBoss, bossName: 'New Name' }, revision: 2 })
    .where(eq(games.slug, 'boss'));
  expect(await picture()).not.toEqual(first);
  expect(draw).toHaveBeenCalledTimes(3);
});

it('does not show a kept picture of a game that was taken down', async () => {
  stubCache();
  expect((await get('/api/games/puzzle/card.png')).status).toBe(200);
  await api.db.update(games).set({ status: 'hidden' }).where(eq(games.slug, 'puzzle'));
  expect((await get('/api/games/puzzle/card.png')).status).toBe(404);
  await api.db.update(games).set({ status: 'published' }).where(eq(games.slug, 'puzzle'));
});

it('still draws the picture when the cache has a problem', async () => {
  const cache = stubCache();
  cache.match.mockRejectedValue(new Error('no cache'));
  cache.put.mockRejectedValue(new Error('no cache'));
  vi.spyOn(console, 'error').mockImplementation(() => {});
  expect((await get('/api/games/boss/card.png')).status).toBe(200);
});
