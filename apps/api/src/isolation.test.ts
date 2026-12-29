import { gameDays, games } from '@bms/db';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { createTestApi } from './testing.ts';

// A maker may see and change only what is theirs. This tries every route that names a game, also
// ones that are added later, as somebody else.

let api: Awaited<ReturnType<typeof createTestApi>>;
beforeAll(async () => {
  api = await createTestApi();
});
afterAll(() => api.dispose());

/** Every route of makers with a game in its address, for example "GET /api/my/games/:slug/stats". */
const routes = () => {
  const all = api.app.routes
    .filter(
      ({ path, method }) => path.startsWith('/api/my/') && path.includes(':') && method !== 'ALL',
    )
    .map(({ method, path }) => `${method} ${path}`);
  return [...new Set(all)];
};

it('gives a stranger nothing of someone else, on any route', async () => {
  const owner = api.browser();
  await api.makeDraft(owner, 'secret-boss');
  await owner.signIn('owner@example.com');
  const [game] = await api.db.select().from(games).where(eq(games.slug, 'secret-boss'));
  await api.db
    .insert(gameDays)
    .values({ gameId: game?.id ?? '', day: '2026-12-29', plays: 7, wins: 1, shares: 2 });

  const signedIn = api.browser();
  await api.makeDraft(signedIn, 'their-own-boss');
  await signedIn.signIn('stranger@example.com');
  const anonymous = api.browser();
  await api.makeDraft(anonymous, 'their-draft');

  expect(routes()).toContain('GET /api/my/games/:slug/stats');
  expect(routes().length).toBeGreaterThanOrEqual(8);
  for (const route of routes()) {
    const [method = '', path = ''] = route.split(' ');
    const mine = path.replace(':slug', 'secret-boss').replace(/:\w+/g, 'x');
    const missing = path.replace(':slug', 'no-such-boss').replace(/:\w+/g, 'x');
    for (const stranger of [signedIn, anonymous]) {
      const init = method === 'GET' ? {} : { method, json: {} };
      const answer = await stranger.request(mine, init);
      expect(answer.status, route).toBe(404);
      // The answer must not even tell that the game exists.
      expect(await answer.text(), route).toBe(await (await stranger.request(missing, init)).text());
    }
  }
  const [after] = await api.db.select().from(games).where(eq(games.slug, 'secret-boss'));
  expect(after).toEqual(game);
  // The owner does get an answer, so the routes above really exist.
  expect((await owner.request('/api/my/games/secret-boss/stats')).status).toBe(200);
});

it('lists only the maker’s own things on routes without a game', async () => {
  const stranger = api.browser();
  await stranger.signIn('curious@example.com');
  for (const path of ['/api/my/games', '/api/my/billing', '/api/me']) {
    const text = await (await stranger.request(path)).text();
    expect(text, path).not.toMatch(/secret-boss|owner@example\.com/);
  }
});
