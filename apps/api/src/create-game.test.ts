import { FakeAiProvider } from '@bms/ai';
import { LIMITS } from '@bms/core';
import { aiCalls, games, rateLimits, siteBosses } from '@bms/db';
import { apiErrorSchema, createdGameSchema, gameWords } from '@bms/shared';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createSlug } from './create-game.ts';
import type { Services } from './services.ts';
import { createSiteAccess } from './site-access.ts';
import { createTestApi } from './testing.ts';

let api: Awaited<ReturnType<typeof createTestApi>>;
type Browser = ReturnType<typeof api.browser>;

let services: Services;

beforeAll(async () => {
  api = await createTestApi();
  services = { ...api.services };
});
beforeEach(async () => {
  Object.assign(api.services, services);
  for (const table of [games, siteBosses, aiCalls, rateLimits]) await api.db.delete(table);
});
afterAll(() => api.dispose());

const post = (browser: Browser, url: unknown) => browser.request('/api/games', { json: { url } });

async function make(browser: Browser, url: string) {
  const response = await post(browser, url);
  expect(response.status).toBe(201);
  const { slug } = createdGameSchema.parse(await response.json());
  const [game] = await api.db.select().from(games).where(eq(games.slug, slug));
  if (!game) throw new Error('not saved');
  return game;
}

async function errorOf(response: Response) {
  return apiErrorSchema.parse(await response.json()).error;
}

describe('POST /api/games', () => {
  it('saves a private draft that only its maker can open', async () => {
    const maker = api.browser();
    const game = await make(maker, 'letterbird.example?utm_source=x');
    expect(game).toMatchObject({
      siteKey: 'letterbird.example',
      status: 'draft',
      official: false,
      ownerId: null,
      config: { productName: 'Letterbird', bossName: 'Spam Phantom', body: 'ghost' },
    });
    expect((await maker.request(`/api/my/games/${game.slug}`)).status).toBe(200);
    const stranger = api.browser();
    expect((await stranger.request(`/api/my/games/${game.slug}`)).status).toBe(404);
    expect((await stranger.request(`/api/games/${game.slug}`)).status).toBe(404);
  });

  it('gives the game to the account of a signed-in maker', async () => {
    const maker = api.browser();
    await maker.signIn('maker@example.com');
    expect((await make(maker, 'taskly.example')).ownerId).not.toBeNull();
  });

  it('asks the AI only once for the same site', async () => {
    const first = await make(api.browser(), 'taskly.example');
    api.services.site = {
      ...api.services.site,
      open: () => () => Promise.reject(new Error('should not be read')),
    };
    const second = await make(api.browser(), 'https://www.taskly.example/?ref=x');
    expect(second.config).toEqual(first.config);
    expect(second.slug).not.toBe(first.slug);
    expect(await api.db.select().from(aiCalls)).toHaveLength(1);
  });

  it('asks again when the saved boss is old or from another prompt', async () => {
    await make(api.browser(), 'taskly.example');
    await api.db.update(siteBosses).set({ createdAt: new Date(0) });
    await make(api.browser(), 'taskly.example');
    await api.db.update(siteBosses).set({ promptVersion: 0 });
    await make(api.browser(), 'taskly.example');
    expect(await api.db.select().from(aiCalls)).toHaveLength(3);
  });

  it('still makes a boss when the AI fails, and does not keep it for others', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    api.services.ai = new FakeAiProvider(new Error('down'));
    const game = await make(api.browser(), 'taskly.example');
    expect(game.config.productName).toBe('Taskly');
    expect(await api.db.select().from(siteBosses)).toHaveLength(0);
    vi.restoreAllMocks();
  });

  it('does not keep a boss for others when the page could not be read', async () => {
    const refuse = async () => new Response('no', { status: 403 });
    const network = {
      fetch: refuse,
      resolveHost: async () => ['93.184.215.14'],
      lookupTxt: async () => [],
    };
    api.services.site = createSiteAccess(network);
    expect(gameWords((await make(api.browser(), 'taskly.example')).config).name).toBe(
      'The Deadline',
    );
    expect(await api.db.select().from(siteBosses)).toHaveLength(0);
  });

  it('does not call the AI when the money for this month is used up', async () => {
    const ai = new FakeAiProvider('{}');
    api.services.ai = ai;
    await api.db.insert(aiCalls).values({
      ...{ id: '1', siteKey: 'x', attempt: 1, result: 'ok', model: 'm', inputTokens: 0 },
      ...{ outputTokens: 0, durationMs: 0, createdAt: new Date() },
      costMicros: LIMITS.aiMonthlyBudgetMicros,
    });
    await make(api.browser(), 'taskly.example');
    expect(ai.requests).toHaveLength(0);
  });

  it.each([
    ['http://127.0.0.1/', 400, 'invalid-request'],
    ['http://localhost:8787', 400, 'invalid-request'],
    ['ftp://taskly.example', 400, 'invalid-request'],
    [42, 400, 'invalid-request'],
    ['no-such-site.com', 422, 'site-unreachable'],
  ])('refuses %s', async (url, status, code) => {
    const response = await post(api.browser(), url);
    expect(response.status).toBe(status);
    expect((await errorOf(response)).code).toBe(code);
    expect(await api.db.select().from(games)).toHaveLength(0);
  });

  it('allows three games a day, and mistakes do not count', async () => {
    const maker = api.browser();
    await post(maker, 'no-such-site.com');
    for (let i = 0; i < LIMITS.freeGamesPerPersonPerDay; i++) await make(maker, `s${i}.example`);
    const response = await post(maker, 'one-more.example');
    expect(response.status).toBe(429);
    expect(Number(response.headers.get('retry-after'))).toBeGreaterThan(80_000);
    expect(await errorOf(response)).toMatchObject({
      code: 'rate-limited',
      message: 'That is enough new games for today. Try again in 24 hours.',
    });
    await make(api.browser(), 'one-more.example');
  });

  it('counts games of an account together, also when they start at the same moment', async () => {
    const maker = api.browser();
    await maker.signIn('maker@example.com');
    const names = ['a1', 'a2', 'a3', 'a4', 'a5'];
    const responses = await Promise.all(names.map((name) => post(maker, `${name}.example`)));
    expect(responses.filter((response) => response.status === 201)).toHaveLength(3);
  });

  it('limits one network, also when every try comes with new cookies', async () => {
    const { max } = LIMITS.newGamesPerNetwork;
    const tries = Array.from({ length: max + 1 }, (_, i) =>
      post(api.browser(`2001:db8::${i + 1}`), 'http://127.0.0.1'),
    );
    const statuses = (await Promise.all(tries)).map((response) => response.status);
    expect(statuses.filter((status) => status === 429)).toHaveLength(1);
    expect((await post(api.browser('2001:db8:0:1::1'), 'taskly.example')).status).toBe(201);
  });

  it('refuses a request that another website sends with a form', async () => {
    const response = await api.app.request(
      'http://localhost/api/games',
      {
        method: 'POST',
        headers: { origin: 'https://evil.example', 'content-type': 'text/plain' },
        body: '{"url":"taskly.example"}',
      },
      api.env,
    );
    expect(response.status).toBe(403);
  });
});

describe('createSiteAccess', () => {
  it.each([
    ['https://bms.com/', 'https://bms.com'],
    ['https://www.bms.com/', 'https://bms.com'],
    ['https://bms.com./', 'https://bms.com'],
    ['https://bms.com/', 'https://www.bms.com'],
    ['https://other.com/', 'https://bms.com'],
  ])('refuses %s when our own address is %s', async (start, own) => {
    const fetcher = vi.fn(
      async () => new Response(null, { status: 302, headers: { location: 'https://bms.com/' } }),
    );
    const network = {
      fetch: fetcher,
      resolveHost: async () => ['93.184.215.14'],
      lookupTxt: async () => [],
    };
    const read = createSiteAccess(network, own).open();
    await expect(read(new URL(start), { types: [], maxBytes: 1 })).rejects.toMatchObject({
      reason: 'not-allowed',
    });
    expect(fetcher).toHaveBeenCalledTimes(start.includes('other') ? 1 : 0);
  });
});

describe('createSlug', () => {
  it.each([
    ['Café Taskly!', /^cafe-taskly-[a-z2-9]{8}$/],
    ['日本', /^game-[a-z2-9]{8}$/],
    ['a'.repeat(60), /^a{30}-[a-z2-9]{8}$/],
  ])('makes a web address from "%s"', (name, pattern) => {
    const slug = createSlug(name);
    expect(slug).toMatch(pattern);
    expect(createdGameSchema.safeParse({ slug }).success).toBe(true);
    expect(createSlug(name)).not.toBe(slug);
  });
});
