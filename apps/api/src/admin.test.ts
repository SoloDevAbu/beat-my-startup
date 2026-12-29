import { games, removalRequests, users } from '@bms/db';
import { adminGamesSchema, adminRemovalsSchema, publicGameSchema } from '@bms/shared';
import { DEMO_BOSSES } from '@bms/shared/demo';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, expect, it, vi } from 'vitest';
import { adminEmails } from './admin.ts';
import { demoGamesSql } from './demo-games.ts';
import { createTestApi } from './testing.ts';

let api: Awaited<ReturnType<typeof createTestApi>>;
let admin: ReturnType<typeof api.browser>;
let maker: ReturnType<typeof api.browser>;
beforeAll(async () => {
  api = await createTestApi({ ADMIN_EMAILS: ' Boss@example.com, second@example.com' });
  maker = api.browser();
  await api.makeDraft(maker, 'their-game', 'https://www.victim.example/pricing');
  await maker.signIn('maker@example.com');
  await maker.request('/api/my/games/their-game/publish', { method: 'POST' });
  admin = api.browser();
  await admin.signIn('boss@example.com');
});
afterAll(() => api.dispose());

const ask = (browser: typeof admin, json: object = {}) =>
  browser.request('/api/removals', {
    json: { url: 'victim.example', email: 'owner@victim.example', reason: '<b>Mine</b>', ...json },
  });
const adminRemovals = async () =>
  adminRemovalsSchema.parse(await (await admin.request('/api/admin/removals')).json());
const openRequests = async () => (await adminRemovals()).removals;
const search = async (q: string) => {
  const response = await admin.request(`/api/admin/games?${new URLSearchParams({ q })}`);
  return adminGamesSchema.parse(await response.json()).games.map((game) => game.slug);
};

it.each([
  ['/api/admin/games', 'GET'],
  ['/api/admin/removals', 'GET'],
  ['/api/admin/games/their-game/hide', 'POST'],
  ['/api/admin/games/their-game/restore', 'POST'],
  ['/api/admin/games/their-game/sponsor', 'POST'],
  ['/api/admin/games/their-game/end-sponsor', 'POST'],
  ['/api/admin/removals/x/close', 'POST'],
])('hides %s from everyone who is not an admin', async (path, method) => {
  for (const browser of [api.browser(), maker]) {
    const response = await browser.request(path, { method });
    expect(response.status).toBe(404);
    const missing = await browser.request('/api/admin-or-not', { method });
    expect(await response.text()).toBe(await missing.text());
  }
  const [game] = await api.db.select().from(games).where(eq(games.slug, 'their-game'));
  expect(game?.status).toBe('published');
});

it('has no admin by accident', async () => {
  const plus = api.browser();
  await plus.signIn('boss+x@example.com');
  const asReal = (browser: typeof admin) =>
    api.app.request(
      'http://localhost/api/admin/games',
      { headers: { cookie: [...browser.cookies].map((pair) => pair.join('=')).join('; ') } },
      {
        ...api.env,
        SERVICES: 'real',
        APP_ORIGIN: 'http://localhost',
        BETTER_AUTH_SECRET: 'local-development-only-this-is-not-a-secret',
      },
    );
  expect((await asReal(admin)).status).toBe(200);
  expect((await asReal(plus)).status).toBe(404);

  expect(adminEmails({ ...api.env, ADMIN_EMAILS: '' })).toEqual([]);
  const { ADMIN_EMAILS: _, ...unset } = api.env;
  expect(adminEmails({ ...unset, SERVICES: 'real' })).toEqual([]);
});

it('needs a proven email', async () => {
  const setVerified = (emailVerified: boolean) =>
    api.db.update(users).set({ emailVerified }).where(eq(users.email, 'boss@example.com'));
  await setVerified(false);
  expect((await admin.request('/api/admin/games')).status).toBe(404);
  await setVerified(true);
  expect((await admin.request('/api/admin/games')).status).toBe(200);
});

it('takes a game down at once, and gives it back as a draft', async () => {
  const seen = async () => (await api.browser().request('/api/games/their-game')).status;
  expect(await seen()).toBe(200);
  expect((await admin.request('/api/admin/games/their-game/hide', { method: 'POST' })).status).toBe(
    200,
  );
  expect(await seen()).toBe(404);
  for (const path of ['/leaderboard', '/card.png']) {
    expect((await api.browser().request(`/api/games/their-game${path}`)).status, path).toBe(404);
  }
  const again = await maker.request('/api/my/games/their-game/publish', { method: 'POST' });
  expect(again.status).toBe(403);

  await admin.request('/api/admin/games/their-game/restore', { method: 'POST' });
  expect(await seen()).toBe(404);
  await maker.request('/api/my/games/their-game/publish', { method: 'POST' });
  expect(await seen()).toBe(200);
  // Restoring a live game must not take it offline.
  const live = await admin.request('/api/admin/games/their-game/restore', { method: 'POST' });
  expect(live.status).toBe(404);
  expect(await seen()).toBe(200);
});

it('forgets a hidden boss without a maker when it is restored', async () => {
  await api.makeDraft(api.browser(), 'orphan', 'https://orphan.example/');
  await api.db
    .update(games)
    .set({ status: 'hidden', makerKeyHash: null })
    .where(eq(games.slug, 'orphan'));
  const response = await admin.request('/api/admin/games/orphan/restore', { method: 'POST' });
  expect(response.status).toBe(200);
  expect(await search('orphan')).toEqual([]);
});

it('brings a demo boss back for everyone', async () => {
  const [demo] = DEMO_BOSSES;
  if (!demo) throw new Error('There are no demo bosses.');
  await api.env.DB.prepare(demoGamesSql(Date.now(), [demo])).run();
  const seen = async () => (await api.browser().request(`/api/games/${demo.slug}`)).status;
  await admin.request(`/api/admin/games/${demo.slug}/hide`, { method: 'POST' });
  expect(await seen()).toBe(404);
  await admin.request(`/api/admin/games/${demo.slug}/restore`, { method: 'POST' });
  expect(await seen()).toBe(200);
  await api.db.delete(games).where(eq(games.id, demo.id));
});

it('keeps a page down until someone proves that the site is theirs', async () => {
  const other = api.browser();
  await api.makeDraft(other, 'same-page', 'https://victim.example/pricing/');
  await api.makeDraft(other, 'same-query', 'https://victim.example/Pricing?x=1');
  await api.makeDraft(other, 'other-page', 'https://victim.example/pricing-tool');
  await other.signIn('other@example.com');
  const publish = async (slug: string) =>
    (await other.request(`/api/my/games/${slug}/publish`, { method: 'POST' })).status;
  await admin.request('/api/admin/games/their-game/hide', { method: 'POST' });
  expect(await publish('same-page')).toBe(403);
  expect(await publish('same-query')).toBe(403);
  const checkout = { json: { plan: 'launch', slug: 'same-page' } };
  expect((await other.request('/api/my/billing/checkout', checkout)).status).toBe(403);
  expect(await publish('other-page')).toBe(200);
  for (const slug of ['other-page', 'same-query']) {
    await other.request(`/api/my/games/${slug}`, { method: 'DELETE' });
  }
  await api.db.update(games).set({ official: true }).where(eq(games.slug, 'same-page'));
  expect(await publish('same-page')).toBe(200);
  await other.request('/api/my/games/same-page', { method: 'DELETE' });
  await admin.request('/api/admin/games/their-game/restore', { method: 'POST' });
});

it('finds games by link, website or a part of them', async () => {
  for (const q of [
    '',
    'their-game',
    'http://localhost/g/their-game',
    'http://localhost/embed/their-game',
    'http://localhost/edit/their-game',
    'http://localhost/api/games/their-game/card.png?v=2',
    'https://app.eu.victim.example/login',
    'https://www.victim.example/',
    'VICTIM.example',
  ]) {
    expect(await search(q), q).toEqual(['their-game']);
  }
  expect(await search('%')).toEqual([]);

  // The owner of a site may paste any of its pages, also with a name in their own language.
  await api.makeDraft(maker, 'their-game-two', 'https://münchen.example/');
  expect(await search('victim.example/about?utm_source=x#top')).toEqual(['their-game']);
  expect(await search('münchen.example')).toEqual(['their-game-two']);
  // A game link never finds a game with a similar name.
  expect(await search('http://localhost/g/their-game?x=1')).toEqual(['their-game']);
  // Another website may have the same path, and "x.example" is not "fox.example".
  await api.makeDraft(maker, 'fox-boss', 'https://shop.fox.example/?page=1');
  expect(await search('https://fox.example/g/their-game')).toEqual(['fox-boss']);
  expect(await search('x.example')).toEqual([]);
  expect(await search('fox')).toEqual(['fox-boss']);
  // A sibling is another website: "a.co.uk" must not find "b.co.uk".
  expect(await search('https://other.fox.example')).toEqual([]);
  // The exact page comes first, although newer bosses are about the same host.
  for (const [slug, path] of Object.entries({ mine: 'Me/App', newer: 'you/app', root: '' })) {
    await api.makeDraft(maker, `hub-${slug}`, `https://hub.example/${path}`);
  }
  await api.db
    .update(games)
    .set({ createdAt: new Date(0) })
    .where(eq(games.slug, 'hub-mine'));
  for (const page of ['Me/App/issues', 'me/app', 'Me']) {
    expect((await search(`https://hub.example/${page}`))[0], page).toBe('hub-mine');
  }
  expect(await search(`${'a.'.repeat(60)}example`)).toEqual([]);
});

it('starts and ends a sponsored week, only for a live boss of a proven site', async () => {
  const send = async (action: string, slug = 'their-game') =>
    (await admin.request(`/api/admin/games/${slug}/${action}`, { method: 'POST' })).status;
  const ofSlug = eq(games.slug, 'their-game');
  const set = (values: Partial<typeof games.$inferInsert>) =>
    api.db.update(games).set(values).where(ofSlug);
  const state = async () => {
    const list = await admin.request('/api/admin/games?q=their-game');
    const seen = await api.browser().request('/api/games/their-game');
    const found = adminGamesSchema.parse(await list.json()).games;
    const game = found.find(({ slug }) => slug === 'their-game');
    return {
      until: game?.sponsoredUntil,
      shown: publicGameSchema.parse(await seen.json()).sponsored,
    };
  };
  await set({ status: 'published', official: false });
  expect(await send('sponsor')).toBe(409);
  await set({ status: 'draft', official: true });
  expect(await send('sponsor')).toBe(409);
  await set({ status: 'published' });
  expect(await state()).toEqual({ until: null, shown: false });

  expect(await send('sponsor')).toBe(200);
  const { until, shown } = await state();
  expect(shown).toBe(true);
  const page = await (await api.browser().request('/g/their-game')).text();
  expect(page).toContain('Sponsored</p>');
  expect(page).toContain('sponsored=1');
  // A second click must not give a longer week.
  expect(await send('sponsor')).toBe(409);
  expect((await state()).until).toBe(until);
  expect(Math.abs((until ?? 0) - Date.now() - 7 * 86_400_000)).toBeLessThan(60_000);
  expect(await send('end-sponsor')).toBe(200);
  expect(await state()).toEqual({ until: null, shown: false });
  await set({ sponsoredUntil: new Date(Date.now() - 1_000) });
  expect(await state()).toEqual({ until: null, shown: false });

  expect(await send('sponsor', 'nothing')).toBe(404);
  expect(await send('end-sponsor', 'nothing')).toBe(404);
  await set({ official: false, sponsoredUntil: null });
});

it('keeps a removal request, tells the admins, and closes it', async () => {
  expect((await ask(api.browser())).status).toBe(201);
  const emails = api.email.outbox.filter((message) => message.kind === 'removal-request');
  expect(emails.map((message) => message.to)).toEqual(['boss@example.com', 'second@example.com']);
  expect(emails[0]?.text).toContain('http://localhost/admin');
  expect(JSON.stringify(emails)).not.toMatch(/Mine|victim/);

  const [request] = await openRequests();
  expect(request).toMatchObject({ url: 'victim.example', email: 'owner@victim.example' });
  await admin.request(`/api/admin/removals/${request?.id}/close`, { method: 'POST' });
  expect(await openRequests()).toEqual([]);
  // Nobody needs the person's email after that.
  expect(await api.db.select().from(removalRequests)).toEqual([]);
});

it('keeps the request when the email fails', async () => {
  const send = vi.spyOn(api.email, 'send').mockRejectedValue(new Error('down'));
  const log = vi.spyOn(console, 'error').mockImplementation(() => {});
  const before = (await adminRemovals()).open;
  expect((await ask(api.browser())).status).toBe(201);
  expect((await adminRemovals()).open).toBe(before + 1);
  expect(log).toHaveBeenCalled();
  send.mockRestore();
  log.mockRestore();
});

it('takes no orders from other websites', async () => {
  for (const path of ['/api/removals', '/api/admin/games/their-game/hide']) {
    const response = await api.app.request(
      `http://localhost${path}`,
      {
        method: 'POST',
        headers: {
          origin: 'https://evil.example',
          'content-type': 'text/plain',
          cookie: [...admin.cookies].map((pair) => pair.join('=')).join('; '),
        },
        body: JSON.stringify({ url: 'a.example', email: 'a@a.example', reason: '' }),
      },
      api.env,
    );
    expect(response.status).toBe(403);
  }
});

it('refuses bad and too many removal requests', async () => {
  const visitor = api.browser();
  expect((await ask(visitor, { email: 'no' })).status).toBe(400);
  expect((await ask(visitor, { url: '' })).status).toBe(400);
  expect((await ask(visitor, { url: 'blah blah' })).status).toBe(400);
  for (let i = 0; i < 5; i++) expect((await ask(visitor)).status).toBe(201);
  expect((await ask(visitor)).status).toBe(429);
});
