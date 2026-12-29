import { games, sessions, users, verifications } from '@bms/db';
import { meSchema } from '@bms/shared';
import { sampleBoss } from '@bms/shared/testing';
import { eq } from 'drizzle-orm';
import { Hono } from 'hono';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { createAuth } from './auth.ts';
import type { AppEnv } from './context.ts';
import { getOrCreateMaker, ownsGame } from './maker.ts';
import { createTestApi, verifyPath } from './testing.ts';

let api: Awaited<ReturnType<typeof createTestApi>>;
beforeAll(async () => {
  api = await createTestApi();
});
afterAll(() => api.dispose());

const me = async (request: ReturnType<typeof api.browser>['request']) =>
  meSchema.parse(await (await request('/api/me')).json());

it('signs a new maker in by email, and out again', async () => {
  const { request, signIn } = api.browser();
  expect((await me(request)).user).toBeNull();
  await signIn('ada@example.com');
  expect((await me(request)).user).toEqual({ email: 'ada@example.com', name: '' });
  await request('/api/auth/sign-out', { json: {} });
  expect((await me(request)).user).toBeNull();
});

it('keeps one account when the same person signs in twice', async () => {
  await api.browser().signIn('twice@example.com');
  await api.browser().signIn('twice@example.com');
  const found = await api.db.select().from(users).where(eq(users.email, 'twice@example.com'));
  expect(found).toHaveLength(1);
});

it('accepts a login link only once', async () => {
  const { signIn } = api.browser();
  await signIn('once@example.com');
  const thief = api.browser();
  const again = await thief.request(verifyPath(api.loginToken('once@example.com')));
  expect(again.headers.get('location')).toContain('/login?error=INVALID_TOKEN');
  expect((await me(thief.request)).user).toBeNull();
});

it('does not accept an expired link', async () => {
  const { request } = api.browser();
  await request('/api/auth/sign-in/magic-link', { json: { email: 'late@example.com' } });
  await api.db.update(verifications).set({ expiresAt: new Date(Date.now() - 1) });
  const late = await request(verifyPath(api.loginToken('late@example.com')));
  expect(late.headers.get('location')).toContain('error=');
  expect((await me(request)).user).toBeNull();
});

it('does not store the login token itself', async () => {
  const { request } = api.browser();
  await request('/api/auth/sign-in/magic-link', { json: { email: 'stored@example.com' } });
  const rows = JSON.stringify(await api.db.select().from(verifications));
  expect(rows).toContain('stored@example.com');
  expect(rows).not.toContain(api.loginToken('stored@example.com'));
});

it('refuses to send people to another site after login', async () => {
  const { request } = api.browser();
  const response = await request('/api/auth/sign-in/magic-link', {
    json: { email: 'next@example.com', callbackURL: 'https://evil.example/' },
  });
  expect(response.status).toBe(403);
});

it('limits links per address, but one visitor cannot use them all up', async () => {
  const json = { email: 'flood@example.com' };
  const ask = (from = api.browser()) =>
    from.request('/api/auth/sign-in/magic-link', { json }).then((r) => r.status);
  const stranger = api.browser();
  for (let i = 0; i < 3; i++) expect(await ask(stranger)).toBe(200);
  expect(await ask(stranger)).toBe(429);
  for (let i = 0; i < 17; i++) expect(await ask()).toBe(200);
  expect(await ask()).toBe(429);
  expect(api.email.outbox.filter((m) => m.to === 'flood@example.com')).toHaveLength(20);
});

it('refuses requests that another site sends with the cookies of a visitor', async () => {
  const { signIn, cookies, request } = api.browser();
  await signIn('csrf@example.com');
  const cookie = [...cookies].map(([name, value]) => `${name}=${value}`).join('; ');
  const response = await api.app.request(
    'http://localhost/api/auth/sign-out',
    {
      method: 'POST',
      headers: { cookie, origin: 'https://evil.example', 'content-type': 'application/json' },
      body: '{}',
    },
    api.env,
  );
  expect(response.status).toBe(403);
  expect((await me(request)).user?.email).toBe('csrf@example.com');
});

it('keeps active people signed in', async () => {
  const { signIn, request } = api.browser();
  await signIn('active@example.com');
  const day = 86_400_000;
  const [user] = await api.db.select().from(users).where(eq(users.email, 'active@example.com'));
  await api.db
    .update(sessions)
    .set({ expiresAt: new Date(Date.now() + 4 * day) })
    .where(eq(sessions.userId, user?.id ?? ''));
  const response = await request('/api/me');
  expect(response.headers.get('set-cookie')).toMatch(/bms\.session_token=.*Max-Age=604800/);
});

it('lets only one of several uses of a link at the same moment sign in', async () => {
  await api
    .browser()
    .request('/api/auth/sign-in/magic-link', { json: { email: 'race@example.com' } });
  const path = verifyPath(api.loginToken('race@example.com'));
  const places = await Promise.all(
    Array.from({ length: 4 }, async () =>
      (await api.browser().request(path)).headers.get('location'),
    ),
  );
  expect(places.filter((place) => place === 'http://localhost/dashboard')).toHaveLength(1);
});

it('limits login requests per visitor', async () => {
  const { request } = api.browser();
  const statuses: number[] = [];
  for (let i = 0; i < 7; i++) {
    const json = { email: `visitor${i}@example.com` };
    statuses.push((await request('/api/auth/sign-in/magic-link', { json })).status);
  }
  expect(statuses).toEqual([200, 200, 200, 200, 200, 429, 429]);
});

it('shows the fake inbox on a local address only', async () => {
  const at = (origin: string) => api.app.request(`${origin}/api/dev/inbox`, {}, api.env);
  expect((await at('http://localhost')).status).toBe(200);
  expect((await at('https://beatmystartup.example')).status).toBe(404);
});

it('offers Google only when its keys are set', async () => {
  expect((await me(api.browser().request)).googleSignIn).toBe(false);
  const withGoogle = await createTestApi({
    GOOGLE_CLIENT_ID: 'test-id',
    GOOGLE_CLIENT_SECRET: 'test-value',
  });
  try {
    const { request } = withGoogle.browser();
    expect((await me(request)).googleSignIn).toBe(true);
    const response = await request('/api/auth/sign-in/social', { json: { provider: 'google' } });
    const { url } = (await response.json()) as { url: string };
    expect(new URL(url).hostname).toBe('accounts.google.com');
    expect(new URL(url).searchParams.get('redirect_uri')).toBe(
      'http://localhost/api/auth/callback/google',
    );
  } finally {
    await withGoogle.dispose();
  }
});

it('needs its own address and secret when services are real', () => {
  const real = { ...api.env, SERVICES: 'real' };
  const services = { email: api.email } as never;
  expect(() => createAuth(real, services, 'https://example.com')).toThrow('must be set');
});

/** The route that creates games belongs to another part of the API, so this stands in for it. */
async function makeDraft(browser: ReturnType<typeof api.browser>, slug: string) {
  const response = await new Hono<AppEnv>()
    .use((c, next) => {
      c.set('auth', createAuth(c.env, { email: api.email } as never, c.req.url));
      return next();
    })
    .get('/', async (c) => c.json(await getOrCreateMaker(c)))
    .request('http://localhost/', {}, api.env);
  const { makerKeyHash } = (await response.json()) as { makerKeyHash: string };
  const cookie = response.headers.getSetCookie()[0] ?? '';
  expect(cookie).toMatch(/^bms_maker=[0-9a-f]{64};.*HttpOnly.*SameSite=Lax/);
  browser.cookies.set('bms_maker', cookie.split(/[=;]/)[1] ?? '');
  await api.db.insert(games).values({
    id: slug,
    slug,
    makerKeyHash,
    siteUrl: 'https://example.com/',
    siteKey: 'example.com',
    config: sampleBoss,
    createdAt: new Date(),
    updatedAt: new Date(),
  });
  return makerKeyHash;
}
const ownerOf = async (slug: string) =>
  (await api.db.select().from(games).where(eq(games.slug, slug)))[0]?.ownerId;

it('moves games made before login to the account, and removes them with the account', async () => {
  const browser = api.browser();
  await makeDraft(browser, 'mine');
  await makeDraft(api.browser(), 'other');
  await browser.signIn('drafts@example.com');
  const [account] = await api.db.select().from(users).where(eq(users.email, 'drafts@example.com'));
  expect(await ownerOf('mine')).toBe(account?.id);
  expect(await ownerOf('other')).toBeNull();

  await api.db.delete(users).where(eq(users.email, 'drafts@example.com'));
  expect(await ownerOf('mine')).toBeUndefined();
  expect(await ownerOf('other')).toBeNull();
});

it("does not give a maker's drafts to a stranger whose login link they open", async () => {
  const victim = api.browser();
  await makeDraft(victim, 'wanted');
  await api
    .browser()
    .request('/api/auth/sign-in/magic-link', { json: { email: 'thief@example.com' } });
  await victim.request(verifyPath(api.loginToken('thief@example.com')));
  expect(await ownerOf('wanted')).toBeNull();
});

it('lets only the account, or before login only the cookie, open a game', () => {
  const makerKeyHash = 'hash';
  const saved = { ownerId: 'ada', makerKeyHash };
  expect(ownsGame({ userId: 'ada', makerKeyHash: null }, saved)).toBe(true);
  expect(ownsGame({ userId: null, makerKeyHash }, saved)).toBe(false);
  expect(ownsGame({ userId: 'stranger', makerKeyHash }, saved)).toBe(false);
  expect(ownsGame({ userId: null, makerKeyHash }, { ownerId: null, makerKeyHash })).toBe(true);
  const unknown = { ownerId: null, makerKeyHash: null };
  expect(ownsGame({ userId: null, makerKeyHash: null }, unknown)).toBe(false);
});
