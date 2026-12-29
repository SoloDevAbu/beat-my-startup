import { games } from '@bms/db';
import { apiErrorSchema, domainProofSchema, myGameSchema, myGamesSchema } from '@bms/shared';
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
    ['see the stats of', '/stats', {}],
    ['see the site proof of', '/domain', {}],
    ['check the site of', '/domain', { method: 'POST' }],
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

<<<<<<< HEAD
it.each([
  ['an insult', 'You idiot', { bossName: 'You idiot' }],
  ['a link', 'See www.evil.com', { enrageLine: 'See www.evil.com' }],
  ['hate as a name', 'Muslims', { productName: 'Muslims', introLine: 'Muslims are evil' }],
  ['a link as the name of the product', 'evil.com/login', { productName: 'evil.com/login' }],
  [
    'a rude attack',
    'Kill yourself',
    { attacks: sampleBoss.attacks.map((attack) => ({ ...attack, label: 'Kill yourself' })) },
  ],
])('refuses a boss with %s, and says which text it is', async (_name, unsafe, change) => {
  const json = { revision: 1, config: { ...sampleBoss, ...change } };
  const response = await ada.request('/api/my/games/adas-boss', { method: 'PUT', json });
  expect(response.status).toBe(400);
  expect(apiErrorSchema.parse(await response.json()).error.message).toContain(`“${unsafe}”`);
  expect((await row('adas-boss'))?.revision).toBe(1);
});

=======
>>>>>>> origin/main
it('refuses new insults and links, but not text that was already there', async () => {
  const maker = api.browser();
  await api.makeDraft(maker, 'polite', 'https://app.example.com/');
  const old = { ...sampleBoss, introLine: 'Visit evil.com now' };
  await api.db.update(games).set({ config: old }).where(eq(games.slug, 'polite'));
  const save = (config: typeof sampleBoss) =>
    maker.request('/api/my/games/polite', { method: 'PUT', json: { revision: 1, config } });
  const refused = await save({ ...old, defeatLine: 'Go to spam-site.com for more' });
  expect(await refused.json()).toMatchObject({
    error: { message: expect.stringContaining('Go to spam-site.com for more') },
  });
<<<<<<< HEAD
  const named = { ...sampleBoss, productName: 'Muslims' };
  await api.db.update(games).set({ config: named }).where(eq(games.slug, 'polite'));
  expect((await save({ ...named, introLine: 'Muslims are evil' })).status).toBe(400);
  await api.db.update(games).set({ config: old }).where(eq(games.slug, 'polite'));
=======
>>>>>>> origin/main
  // The new name of the product does not become an allowed text by itself.
  expect((await save({ ...old, productName: 'spam-site.com' })).status).toBe(400);
  expect((await save({ ...old, defeatLine: 'You beat example.com!' })).status).toBe(200);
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

describe('proving that a site is yours', () => {
  const PAGE = 'https://example.com/';
  const proofOf = async (browser: typeof ada, slug: string) =>
    domainProofSchema.parse(await (await browser.request(`/api/my/games/${slug}/domain`)).json());
  const check = (browser: typeof ada, slug: string) =>
    browser.request(`/api/my/games/${slug}/domain`, { method: 'POST' });

  it('marks the games of that maker as official, and nobody else', async () => {
    const owner = api.browser();
    await api.makeDraft(owner, 'official');
    await api.makeDraft(owner, 'same-page', 'https://www.example.com/');
    await api.makeDraft(owner, 'elsewhere', 'https://victim.example/');
    await api.makeDraft(owner, 'other-page', 'https://example.com/other');
    expect((await check(owner, 'official')).status).toBe(401);
    await owner.signIn('owner@example.com');
    const rival = api.browser();
    await api.makeDraft(rival, 'rival');
    await rival.signIn('rival@example.com');

    expect(await code(await check(owner, 'official'))).toBe('domain-not-verified');
    const proof = await proofOf(owner, 'official');
    expect(proof.official).toBe(false);
    api.pages.set(PAGE, `<head>${proof.metaTag}</head>`);

    // The rival can see the owner's tag on the site, but it does not work for another account.
    expect((await proofOf(rival, 'rival')).metaTag).not.toBe(proof.metaTag);
    expect(await code(await check(rival, 'rival'))).toBe('domain-not-verified');

    expect((await check(owner, 'official')).status).toBe(200);
    expect((await proofOf(owner, 'official')).official).toBe(true);
    expect((await row('official'))?.official).toBe(true);
    expect((await row('same-page'))?.official).toBe(true);
    for (const slug of ['rival', 'elsewhere', 'other-page']) {
      expect((await row(slug))?.official).toBe(false);
    }
    api.pages.clear();
  });

  it('accepts a DNS record too', async () => {
    const owner = api.browser();
    await api.makeDraft(owner, 'by-dns');
    await owner.signIn('dns@example.com');
    const { dnsName, dnsValue } = await proofOf(owner, 'by-dns');
    api.txtRecords.set(dnsName, [dnsValue]);
    expect((await check(owner, 'by-dns')).status).toBe(200);
  });

  it('limits how often one account can make us open websites', async () => {
    const owner = api.browser();
    await api.makeDraft(owner, 'eager');
    await owner.signIn('eager@example.com');
    for (let i = 0; i < 20; i++) expect((await check(owner, 'eager')).status).toBe(422);
    expect((await check(owner, 'eager')).status).toBe(429);
  });
});
