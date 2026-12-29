import { FakeAiProvider } from '@bms/ai';
import { createDb, games } from '@bms/db';
import { createTestD1 } from '@bms/db/testing';
import { apiErrorSchema, publicGameSchema } from '@bms/shared';
import { sampleBoss } from '@bms/shared/testing';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { createApp } from './app.ts';
import { FakeEmailProvider } from './fakes/email.ts';
import { FakePaymentProvider } from './fakes/payments.ts';
import { createServices, type Env } from './services.ts';

let env: Env;
let dispose: () => Promise<void>;

const app = createApp(() => ({
  ai: new FakeAiProvider('{}'),
  email: new FakeEmailProvider(),
  payments: new FakePaymentProvider(),
}));
const get = (path: string) => app.request(path, {}, env);

beforeAll(async () => {
  const test = await createTestD1();
  dispose = test.dispose;
  env = { DB: test.d1, SERVICES: 'fake' };
  const base = {
    siteUrl: 'https://example.com/',
    siteKey: 'example.com',
    config: sampleBoss,
    createdAt: new Date(),
    updatedAt: new Date(),
  };
  await createDb(test.d1)
    .insert(games)
    .values([
      { ...base, id: '1', slug: 'taskly', status: 'published' },
      { ...base, id: '2', slug: 'removed', status: 'hidden' },
      { ...base, id: '3', slug: 'unfinished', status: 'draft' },
    ]);
});
afterAll(() => dispose());

it('reports that it is healthy', async () => {
  const response = await get('/api/health');
  expect(response.status).toBe(200);
  expect(response.headers.get('x-content-type-options')).toBe('nosniff');
});

it('returns a public game without internal fields', async () => {
  const body = await (await get('/api/games/taskly')).json();
  expect(publicGameSchema.strict().parse(body)).toMatchObject({
    slug: 'taskly',
    official: false,
    config: sampleBoss,
  });
});

it.each(['missing', 'removed', 'unfinished', 'NOT%20A%20SLUG'])(
  'answers 404 for the game "%s"',
  async (slug) => {
    const response = await get(`/api/games/${slug}`);
    expect(response.status).toBe(404);
    expect(apiErrorSchema.parse(await response.json()).error.code).toBe('not-found');
  },
);

it('answers unknown API paths with a JSON error', async () => {
  const response = await get('/api/nope');
  expect(response.status).toBe(404);
  expect(apiErrorSchema.parse(await response.json()).error.code).toBe('not-found');
});

it('never falls back to fake services by itself', () => {
  expect(() => createServices({ ...env, SERVICES: '' })).toThrow();
  expect(() => createServices({ ...env, SERVICES: 'production' })).toThrow();
});
