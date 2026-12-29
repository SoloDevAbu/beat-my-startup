import { gameDays, games, paymentEvents } from '@bms/db';
import { billingSchema, domainProofSchema, gameStatsSchema, type PaymentEvent } from '@bms/shared';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { createTestApi } from './testing.ts';

// A maker may see and change only what is theirs. The victims here are a paying maker with a live
// boss, and a visitor who has a draft but no account.

let api: Awaited<ReturnType<typeof createTestApi>>;
type Browser = ReturnType<typeof api.browser>;
let victim: Browser;
let signedIn: Browser;
let anonymous: Browser;
let everything: () => Promise<unknown>;

beforeAll(async () => {
  api = await createTestApi();
  victim = api.browser();
  await api.makeDraft(victim, 'secret-boss');
  await victim.signIn('victim@example.com');
  await api.makeDraft(api.browser(), 'secret-draft');
  signedIn = api.browser();
  await api.makeDraft(signedIn, 'my-boss');
  await signedIn.signIn('stranger@example.com');
  anonymous = api.browser();
  await api.makeDraft(anonymous, 'my-draft');

  await api.db.update(games).set({ status: 'published' }).where(eq(games.slug, 'secret-boss'));
  const secret = await gameOf('secret-boss');
  const accountId = secret.ownerId ?? '';
  const event: PaymentEvent = {
    type: 'pro.active',
    id: 'pro',
    occurredAt: Date.now(),
    accountId,
    reference: 'sub',
    customerId: 'customer',
    paidUntil: Date.now() + 86_400_000,
  };
  await api.db
    .insert(paymentEvents)
    .values({ id: 'pro', accountId, event, receivedAt: new Date() });
  for (const slug of ['secret-boss', 'secret-draft']) {
    const { id: gameId } = await gameOf(slug);
    const day = { gameId, day: '2026-12-29', plays: 7, wins: 1, shares: 2 };
    await api.db.insert(gameDays).values(day);
  }
  everything = async () => [
    await gameOf('secret-boss'),
    await gameOf('secret-draft'),
    await api.db.select().from(gameDays),
    await api.db.select().from(paymentEvents),
  ];
});
afterAll(() => api.dispose());

async function gameOf(slug: string) {
  const [game] = await api.db.select().from(games).where(eq(games.slug, slug));
  if (!game) throw new Error(`There is no game ${slug}`);
  return game;
}

const makerRoutes = () => {
  const all = api.app.routes.filter(({ path }) => path.startsWith('/api/my/'));
  return [...new Set(all.map(({ method, path }) => `${method} ${path}`))].sort();
};

it('knows every route of makers', () => {
  // A new route fails here. If it can reach someone's data without the game in its address, add a
  // test for it below. Routes with ":slug" are tried without any change to this file.
  expect(makerRoutes().filter((route) => !route.includes('/:'))).toEqual([
    'ALL /api/my/account/*',
    'ALL /api/my/billing/*',
    'ALL /api/my/games/*',
    'DELETE /api/my/account',
    'GET /api/my/billing',
    'GET /api/my/games',
    'POST /api/my/billing/checkout',
    'POST /api/my/billing/portal',
  ]);
});

it('answers on every route as if the game of someone else did not exist', async () => {
  const before = await everything();
  const routes = makerRoutes().filter((route) => route.includes('/:') && !route.startsWith('ALL'));
  expect(routes).toContain('GET /api/my/games/:slug/stats');
  for (const route of routes) {
    const [method = '', path = ''] = route.split(' ');
    const init = method === 'GET' ? {} : { method, json: {} };
    for (const slug of ['secret-boss', 'secret-draft']) {
      const place = path.replace(':slug', slug);
      // Another kind of name needs a real value here, or the test would prove nothing.
      expect(place, 'a name that this test does not know').not.toContain(':');
      for (const stranger of [signedIn, anonymous]) {
        const answer = await stranger.request(place, init);
        const missing = await stranger.request(path.replace(':slug', 'no-such-boss'), init);
        expect(answer.status, `${route} for ${slug}`).toBe(404);
        expect(await answer.text(), route).toBe(await missing.text());
      }
    }
  }
  expect(await everything()).toEqual(before);
});

it('keeps the numbers of others out of a maker’s own stats and list', async () => {
  const response = await signedIn.request('/api/my/games/my-boss/stats');
  expect(gameStatsSchema.parse(await response.json())).toEqual({
    total: { plays: 0, wins: 0, shares: 0 },
    days: null,
  });
  const list = await (await signedIn.request('/api/my/games')).text();
  expect(list).toContain('my-boss');
  expect(list).not.toMatch(/secret|"plays":7/);
});

it('gives nobody the plan of someone else', async () => {
  const free = { pro: null, launched: [], canManage: false };
  const own = await signedIn.request('/api/my/billing');
  expect(billingSchema.parse(await own.json())).toEqual(free);
  const paid = await victim.request('/api/my/billing');
  expect(billingSchema.parse(await paid.json()).pro).not.toBeNull();

  const portal = await signedIn.request('/api/my/billing/portal', { json: {} });
  expect(portal.status).toBe(404);
  for (const slug of ['secret-boss', 'secret-draft']) {
    const json = { plan: 'launch', slug };
    expect((await signedIn.request('/api/my/billing/checkout', { json })).status).toBe(404);
  }
});

it('changes nothing of others when a maker proves a site or deletes the account', async () => {
  const before = await everything();
  // All these games are about the same site.
  const response = await signedIn.request('/api/my/games/my-boss/domain');
  const { dnsName, dnsValue } = domainProofSchema.parse(await response.json());
  api.txtRecords.set(dnsName, [dnsValue]);
  const proven = await signedIn.request('/api/my/games/my-boss/domain', { method: 'POST' });
  expect(proven.status).toBe(200);
  expect((await gameOf('my-boss')).official).toBe(true);
  expect(await everything()).toEqual(before);

  const gone = await signedIn.request('/api/my/account', { method: 'DELETE' });
  expect(gone.status).toBe(200);
  await expect(gameOf('my-boss')).rejects.toThrow();
  expect(await everything()).toEqual(before);
});
