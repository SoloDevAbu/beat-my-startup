import { games } from '@bms/db';
import { apiErrorSchema, myGameSchema, myGamesSchema } from '@bms/shared';
import { sampleBoss } from '@bms/shared/testing';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createTestApi } from './testing.ts';

let api: Awaited<ReturnType<typeof createTestApi>>;
let ada: ReturnType<typeof api.browser>;
beforeAll(async () => {
  api = await createTestApi();
  ada = api.browser();
  await api.makeDraft(ada, 'adas-boss');
  await ada.signIn('ada@example.com');
});
afterAll(() => api.dispose());

const row = async (slug: string) =>
  (await api.db.select().from(games).where(eq(games.slug, slug)))[0];
const code = async (response: Response) => apiErrorSchema.parse(await response.json()).error.code;
const edited = { ...sampleBoss, bossName: 'The New Deadline' };

describe('makers cannot reach each other', () => {
  const attempts = [
    ['read', '', {}],
    ['edit', '', { method: 'PUT', json: { revision: 1, config: edited } }],
    ['delete', '', { method: 'DELETE' }],
    ['publish', '/publish', { method: 'POST' }],
    ['unpublish', '/unpublish', { method: 'POST' }],
  ] as const;

  it.each(attempts)('nobody else can %s a game', async (_name, path, init) => {
    const stranger = api.browser();
    const eve = api.browser();
    await api.makeDraft(eve, `eves-${crypto.randomUUID().slice(0, 8)}`);
    await eve.signIn(`eve-${crypto.randomUUID()}@example.com`);
    // This browser made the game, but it belongs to an account now.
    const signedOut = api.browser();
    signedOut.cookies.set('bms_maker', ada.cookies.get('bms_maker') ?? '');

    const before = await row('adas-boss');
    for (const browser of [stranger, eve, signedOut]) {
      const response = await browser.request(`/api/my/games/adas-boss${path}`, init);
      const missing = await browser.request(`/api/my/games/no-such-game${path}`, init);
      expect(response.status).toBe(404);
      // The same answer as for a missing game, so nobody learns that this draft exists.
      expect(await response.text()).toBe(await missing.text());
    }
    expect(await row('adas-boss')).toEqual(before);
  });

  it('lists only the games of the account', async () => {
    const eve = api.browser();
    await api.makeDraft(eve, 'eves-boss');
    expect(await code(await eve.request('/api/my/games'))).toBe('not-signed-in');
    await eve.signIn('eve@example.com');
    const slugs = async (browser: typeof eve) =>
      myGamesSchema
        .parse(await (await browser.request('/api/my/games')).json())
        .games.map((game) => game.slug);
    expect(await slugs(eve)).toEqual(['eves-boss']);
    expect(await slugs(ada)).toEqual(['adas-boss']);
  });

  it('refuses a request that another site sends with the cookies of the maker', async () => {
    const cookie = [...ada.cookies].map(([name, value]) => `${name}=${value}`).join('; ');
    const response = await api.app.request(
      'http://localhost/api/my/games/adas-boss/publish',
      { method: 'POST', headers: { cookie, origin: 'https://evil.example' } },
      api.env,
    );
    expect(response.status).toBe(403);
    expect((await row('adas-boss'))?.status).toBe('draft');
  });
});

it('lets a visitor edit and delete a draft before signing in, but not publish it', async () => {
  const visitor = api.browser();
  await api.makeDraft(visitor, 'early');
  const saved = await visitor.request('/api/my/games/early', {
    method: 'PUT',
    json: { revision: 1, config: edited },
  });
  expect(myGameSchema.parse(await saved.json())).toMatchObject({
    revision: 2,
    saved: false,
    config: edited,
  });
  const publish = await visitor.request('/api/my/games/early/publish', { method: 'POST' });
  expect(publish.status).toBe(401);
  expect((await visitor.request('/api/my/games/early', { method: 'DELETE' })).status).toBe(200);
  expect(await row('early')).toBeUndefined();
});

it('saves nothing when the game was changed in another tab', async () => {
  const maker = api.browser();
  await api.makeDraft(maker, 'tabs');
  const save = (bossName: string) =>
    maker.request('/api/my/games/tabs', {
      method: 'PUT',
      json: { revision: 1, config: { ...sampleBoss, bossName } },
    });
  const both = await Promise.all([save('First'), save('Second')]);
  expect(both.map((r) => r.status).sort()).toEqual([200, 409]);
  expect((await row('tabs'))?.revision).toBe(2);
});

it.each([
  ['a boss that breaks the rules', { revision: 1, config: { ...sampleBoss, attacks: [] } }],
  ['fields that makers may not set', { revision: 1, config: sampleBoss, official: true }],
  ['a huge request', { revision: 1, config: { ...sampleBoss, bossName: 'x'.repeat(40_000) } }],
])('refuses %s', async (_name, json) => {
  const response = await ada.request('/api/my/games/adas-boss', { method: 'PUT', json });
  expect([400, 413]).toContain(response.status);
  expect(await code(response)).toBe('invalid-request');
  expect((await row('adas-boss'))?.revision).toBe(1);
});

it('publishes, and shows players the newest version until it is unpublished', async () => {
  const maker = api.browser();
  await api.makeDraft(maker, 'live');
  await maker.signIn('live@example.com');
  const act = (path: string) => maker.request(`/api/my/games/live/${path}`, { method: 'POST' });
  const publicStatus = async () => (await api.browser().request('/api/games/live')).status;

  expect(await publicStatus()).toBe(404);
  expect((await act('publish')).status).toBe(200);
  await maker.request('/api/my/games/live', {
    method: 'PUT',
    json: { revision: 1, config: edited },
  });
  const seen = await api.browser().request('/api/games/live');
  expect(await seen.json()).toMatchObject({ revision: 2, config: edited });
  expect((await act('unpublish')).status).toBe(200);
  expect(await publicStatus()).toBe(404);
});

it('keeps to the number of published games, also at the same moment', async () => {
  const maker = api.browser();
  const slugs = ['one', 'two', 'three', 'four', 'five'];
  for (const slug of slugs) await api.makeDraft(maker, slug);
  await maker.signIn('many@example.com');
  const publish = (slug: string) =>
    maker.request(`/api/my/games/${slug}/publish`, { method: 'POST' });
  const results = await Promise.all(slugs.map(publish));
  expect(results.map((r) => r.status).sort()).toEqual([200, 200, 200, 403, 403]);

  const live = slugs.filter((_, i) => results[i]?.status === 200);
  const waiting = slugs.filter((_, i) => results[i]?.status === 403);
  // Publishing a live game again is not one more game.
  expect((await publish(live[0] ?? '')).status).toBe(200);
  await maker.request(`/api/my/games/${live[0]}/unpublish`, { method: 'POST' });
  expect((await publish(waiting[0] ?? '')).status).toBe(200);
});

it('does not let a maker bring back a game that an admin took down', async () => {
  const maker = api.browser();
  await api.makeDraft(maker, 'banned');
  await maker.signIn('banned@example.com');
  await api.db.update(games).set({ status: 'hidden' }).where(eq(games.slug, 'banned'));
  for (const path of ['publish', 'unpublish']) {
    const response = await maker.request(`/api/my/games/banned/${path}`, { method: 'POST' });
    expect(await code(response)).toBe('forbidden');
  }
  const removal = await maker.request('/api/my/games/banned', { method: 'DELETE' });
  expect(await code(removal)).toBe('forbidden');
  expect((await row('banned'))?.status).toBe('hidden');
});
