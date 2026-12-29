import { games } from '@bms/db';
import { apiErrorSchema, publicGameSchema } from '@bms/shared';
import { sampleBoss } from '@bms/shared/testing';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { createServices } from './services.ts';
import { createTestApi } from './testing.ts';

let api: Awaited<ReturnType<typeof createTestApi>>;
const get = (path: string) => api.browser().request(path);

beforeAll(async () => {
  api = await createTestApi();
  const base = {
    siteUrl: 'https://example.com/',
    siteKey: 'example.com',
    config: sampleBoss,
    createdAt: new Date(),
    updatedAt: new Date(),
  };
  await api.db.insert(games).values([
    { ...base, id: '1', slug: 'taskly', status: 'published' },
    { ...base, id: '2', slug: 'removed', status: 'hidden' },
    { ...base, id: '3', slug: 'unfinished', status: 'draft' },
  ]);
});
afterAll(() => api.dispose());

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
  expect(() => createServices({ ...api.env, SERVICES: '' })).toThrow();
  expect(() => createServices({ ...api.env, SERVICES: 'production' })).toThrow();
});
