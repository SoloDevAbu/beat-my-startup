import { games } from '@bms/db';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { createTestApi } from './testing.ts';

let api: Awaited<ReturnType<typeof createTestApi>>;
beforeAll(async () => {
  api = await createTestApi();
});
afterAll(() => api.dispose());

/** The answer for a player on the maker's site. */
const open = (path: string) => api.browser().request(path);

it('can be framed by any site, sandboxed, and only with Pro', async () => {
  const maker = api.browser();
  await api.makeDraft(maker, 'framed');
  await maker.signIn('framed@example.com');
  expect((await open('/embed/framed')).status).toBe(404);
  await maker.request('/api/my/games/framed/publish', { method: 'POST' });
  const refused = await open('/embed/framed');
  expect(refused.status).toBe(403);
  expect(await refused.text()).not.toContain('game-data');

  const [game] = await api.db.select().from(games).where(eq(games.slug, 'framed'));
  const { body, headers } = await api.payments.signWebhook({
    type: 'pro.active',
    id: 'evt-embed',
    occurredAt: Date.now(),
    accountId: game?.ownerId ?? '',
    reference: 'sub-embed',
    customerId: 'cus-embed',
    paidUntil: Date.now() + 86_400_000,
  });
  await api.app.request('/api/webhooks/payments', { method: 'POST', body, headers }, api.env);

  const embed = await open('/embed/framed');
  expect(embed.status).toBe(200);
  expect(await embed.text()).toContain('id="game-data"');
  expect(embed.headers.get('x-frame-options')).toBeNull();
  const policy = embed.headers.get('content-security-policy') ?? '';
  expect(policy).toMatch(/^sandbox /);
  expect(policy).not.toContain('allow-top-navigation');
  expect(embed.headers.get('x-robots-tag')).toBe('noindex');
});

it('leaves every other page closed to other sites', async () => {
  for (const path of ['/g/framed', '/api/me', '/api/games/framed']) {
    expect((await open(path)).headers.get('x-frame-options')).toBe('SAMEORIGIN');
  }
});
