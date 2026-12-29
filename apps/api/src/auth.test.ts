import { games, users, verifications } from '@bms/db';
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

it('limits links per address, whoever asks', async () => {
  const ask = () =>
    api.browser().request('/api/auth/sign-in/magic-link', { json: { email: 'flood@example.com' } });
  for (let i = 0; i < 5; i++) expect((await ask()).status).toBe(200);
  expect((await ask()).status).toBe(429);
  expect(api.email.outbox.filter((m) => m.to === 'flood@example.com')).toHaveLength(5);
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

it('moves games made before login to the account, and closes the cookie to them', async () => {
  // The route that creates games belongs to another part of the API, so make one here.
  const { request, signIn, cookies } = api.browser();
  const maker = await new Hono<AppEnv>()
    .use((c, next) => {
      c.set('auth', createAuth(c.env, { email: api.email } as never, c.req.url));
      return next();
    })
    .get('/', async (c) => c.json(await getOrCreateMaker(c)))
    .request('http://localhost/', {}, api.env);
  const { makerKeyHash } = (await maker.json()) as { makerKeyHash: string };
  const cookie = maker.headers.getSetCookie()[0] ?? '';
  expect(cookie).toMatch(/^bms_maker=[0-9a-f]{64};.*HttpOnly.*SameSite=Lax/);
  cookies.set('bms_maker', cookie.split(/[=;]/)[1] ?? '');

  const base = { siteUrl: 'https://example.com/', siteKey: 'example.com', config: sampleBoss };
  const times = { createdAt: new Date(), updatedAt: new Date() };
  await api.db.insert(games).values([
    { ...base, ...times, id: 'mine', slug: 'mine', makerKeyHash },
    { ...base, ...times, id: 'other', slug: 'other', makerKeyHash: 'someone-else' },
  ]);

  await signIn('drafts@example.com');
  expect((await me(request)).user?.email).toBe('drafts@example.com');
  const [account] = await api.db.select().from(users).where(eq(users.email, 'drafts@example.com'));
  const rows = await api.db.select().from(games);
  expect(rows.map((g) => [g.id, g.ownerId])).toEqual([
    ['mine', account?.id],
    ['other', null],
  ]);

  const mine = { ownerId: account?.id ?? '', makerKeyHash };
  expect(ownsGame({ userId: account?.id ?? null, makerKeyHash: null }, mine)).toBe(true);
  expect(ownsGame({ userId: null, makerKeyHash }, mine)).toBe(false);
  expect(ownsGame({ userId: 'stranger', makerKeyHash }, mine)).toBe(false);
  expect(ownsGame({ userId: null, makerKeyHash }, { ownerId: null, makerKeyHash })).toBe(true);
  const unknown = { ownerId: null, makerKeyHash: null };
  expect(ownsGame({ userId: null, makerKeyHash: null }, unknown)).toBe(false);
});
