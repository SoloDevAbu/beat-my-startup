import { games } from '@bms/db';
import { apiErrorSchema, publicGameSchema } from '@bms/shared';
import { sampleBoss } from '@bms/shared/testing';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { DodoPaymentProvider } from './providers/dodo.ts';
import { ResendEmailProvider } from './providers/resend.ts';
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

it('starts real services only with every setting, and names the ones that are missing', () => {
  const settings = {
    ...api.env,
    SERVICES: 'real',
    APP_ORIGIN: 'https://bms.example',
    BETTER_AUTH_SECRET: 'x'.repeat(32),
    PLAY_SESSION_SECRET: 'y'.repeat(32),
    ADMIN_EMAILS: 'admin@bms.example',
    ANTHROPIC_API_KEY: 'x',
    RESEND_API_KEY: 'x',
    EMAIL_FROM: 'boss@bms.example',
    DODO_PAYMENTS_API_KEY: 'x',
    DODO_PAYMENTS_WEBHOOK_SECRET: `whsec_${btoa('not-a-real-secret-only-for-tests')}`,
    DODO_PAYMENTS_MODE: 'test',
    DODO_LAUNCH_PRODUCT_ID: 'x',
    DODO_PRO_PRODUCT_ID: 'x',
  };
  const services = createServices(settings);
  expect(services.payments).toBeInstanceOf(DodoPaymentProvider);
  expect(services.email).toBeInstanceOf(ResendEmailProvider);
  expect(() => createServices({ ...settings, RESEND_API_KEY: '', EMAIL_FROM: '' })).toThrow(
    'Missing settings: RESEND_API_KEY, EMAIL_FROM',
  );
  for (const wrong of [
    { DODO_PAYMENTS_MODE: 'Live' },
    { DODO_PAYMENTS_WEBHOOK_SECRET: 'whsec_!' },
    { APP_ORIGIN: 'https://bms.example/' },
    { APP_ORIGIN: 'http://bms.example' },
    { BETTER_AUTH_SECRET: 'short' },
    { PLAY_SESSION_SECRET: 'short' },
  ]) {
    const [name = ''] = Object.keys(wrong);
    expect(() => createServices({ ...settings, ...wrong })).toThrow(name);
  }
});
