import { gameDays, games, plays } from '@bms/db';
import { weeklySchema } from '@bms/shared';
import { sampleBoss } from '@bms/shared/testing';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { createTestApi } from './testing.ts';

let api: Awaited<ReturnType<typeof createTestApi>>;
const get = (path: string) => api.browser().request(path);
const day = (ago: number) => new Date(Date.now() - ago * 86_400_000).toISOString().slice(0, 10);

beforeAll(async () => {
  api = await createTestApi();
  const add = (slug: string, change: Partial<typeof games.$inferInsert> = {}) =>
    api.db.insert(games).values({
      id: slug,
      slug,
      siteUrl: 'https://example.com/',
      siteKey: 'example.com',
      config: { ...sampleBoss, bossName: `Boss ${slug}` },
      status: 'published',
      official: true,
      createdAt: new Date(),
      updatedAt: new Date(),
      ...change,
    });
  await add('popular');
  await add('old-hit');
  await add('sponsor', { sponsoredUntil: new Date(Date.now() + 60_000) });
  await add('ex-sponsor', { sponsoredUntil: new Date(Date.now() - 60_000) });
  await add('hard-sponsor', { sponsoredUntil: new Date(Date.now() + 60_000) });
  await add('hardest');
  await add('unofficial', { official: false });
  await add('hidden', { status: 'hidden' });
  await add('draft', { status: 'draft' });
  const count = (gameId: string, ago: number, fights: number, wins: number) => ({
    gameId,
    day: day(ago),
    plays: fights,
    wins,
    shares: 0,
  });
  await api.db
    .insert(gameDays)
    .values([
      count('popular', 0, 10, 2),
      count('popular', 6, 5, 1),
      count('popular', 7, 100, 100),
      count('old-hit', 8, 900, 1),
      count('ex-sponsor', 1, 3, 3),
      count('hard-sponsor', 2, 20, 10),
      count('hardest', 0, 5, 0),
      count('unofficial', 0, 999, 0),
      count('hidden', 0, 999, 0),
    ]);
  await api.db.insert(plays).values({
    id: 'secret-id',
    shareId: 'share-id',
    gameId: 'popular',
    revision: 1,
    outcome: 'win',
    score: 9_000,
    durationMs: 30_000,
    accepted: true,
    playerName: 'Ada',
    createdAt: new Date(),
  });
});
afterAll(() => api.dispose());

it('lists official bosses by the plays of the last 7 days, sponsored ones first', async () => {
  const { bosses } = weeklySchema.parse(await (await get('/api/weekly')).json());
  expect(bosses.map(({ slug, sponsored, plays, wins }) => [slug, sponsored, plays, wins])).toEqual([
    ['hard-sponsor', true, 20, 10],
    ['sponsor', true, 0, 0],
    ['popular', false, 15, 3],
    ['hardest', false, 5, 0],
    ['ex-sponsor', false, 3, 3],
    ['old-hit', false, 0, 0],
  ]);
});

it('ranks the hardest bosses by results alone, and only with enough fights', async () => {
  const { bosses } = weeklySchema.parse(await (await get('/api/weekly/hardest')).json());
  expect(bosses.map(({ slug, sponsored }) => [slug, sponsored])).toEqual([
    ['hardest', false],
    ['popular', false],
    ['hard-sponsor', true],
  ]);
  expect(bosses.map(({ champion }) => champion)).toEqual([
    null,
    { name: 'Ada', score: 9_000 },
    null,
  ]);
});

it.each(['/featured', '/leaderboard'])(
  'gives %s a title and links without scripts',
  async (path) => {
    const response = await get(path);
    const page = await response.text();
    expect(response.status).toBe(200);
    expect(page.match(/<title>/g)).toHaveLength(1);
    expect(page).toContain('<a href="/g/popular">Boss popular</a>');
    expect(page).toContain(`rel="canonical" href="http://localhost${path}"`);
    expect(page).toContain('Sponsored');
    for (const secret of ['unofficial', 'hidden', 'draft', 'secret-id']) {
      expect(page).not.toContain(secret);
    }
  },
);

it('shows the web app, and keeps no error, when the database fails', async () => {
  const DB = {
    prepare: () => {
      throw new Error('Test: the database is down');
    },
  };
  const env = { ...api.env, DB: DB as unknown as D1Database };
  for (const path of ['/featured', '/leaderboard']) {
    const response = await api.app.request(`http://localhost${path}`, {}, env);
    expect(response.status).toBe(500);
    expect(response.headers.get('x-robots-tag')).toBe('noindex');
    expect(await response.text()).toContain('<script type="module"');
  }
  const answer = await api.app.request('http://localhost/api/weekly', {}, env);
  expect(answer.status).toBe(500);
  expect(answer.headers.get('cache-control')).toBeNull();
});
