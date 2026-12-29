import {
  gameDays,
  games,
  paymentEvents,
  prizeClaims,
  prizes,
  sessions,
  users,
  verifications,
  winners,
} from '@bms/db';
import { apiErrorSchema, type PaymentEvent } from '@bms/shared';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { createTestApi } from './testing.ts';

let api: Awaited<ReturnType<typeof createTestApi>>;
beforeAll(async () => {
  api = await createTestApi();
});
afterAll(() => api.dispose());

const remove = (browser: ReturnType<typeof api.browser>) =>
  browser.request('/api/my/account', { method: 'DELETE' });
const slugs = async () => (await api.db.select().from(games)).map((game) => game.slug).sort();

it('deletes the account and everything in it, and nothing of anyone else', async () => {
  const [ada, bob] = [api.browser(), api.browser()];
  await api.makeDraft(ada, 'ada-one');
  await api.makeDraft(ada, 'ada-hidden');
  await api.makeDraft(bob, 'bob-one');
  await ada.signIn('ada@example.com');
  await bob.signIn('bob@example.com');
  for (const slug of ['ada-one', 'bob-one']) {
    const [game] = await api.db.select().from(games).where(eq(games.slug, slug));
    await api.db
      .insert(gameDays)
      .values({ gameId: game?.id ?? '', day: '2026-12-29', plays: 1, wins: 0, shares: 0 });
  }
  await api.db.update(games).set({ status: 'hidden' }).where(eq(games.slug, 'ada-hidden'));
  for (const slug of ['ada-hidden', 'bob-one']) {
    const [game] = await api.db.select().from(games).where(eq(games.slug, slug));
    const gameId = game?.id ?? '';
    const email = `player@${slug}.example`;
    const prize = { prizeLabel: '30% off', prizeCode: 'CODE' };
    const now = new Date();
    await api.db.insert(prizes).values({ gameId, label: '30% off', code: 'CODE' });
    await api.db
      .insert(prizeClaims)
      .values({ tokenHash: slug, gameId, playId: slug, email, expiresAt: now });
    await api.db
      .insert(winners)
      .values({ id: slug, gameId, playId: slug, email, ...prize, verifiedAt: now });
  }
  await ada.request('/api/auth/sign-in/magic-link', {
    json: { email: 'ADA@Example.com', callbackURL: '/' },
  });
  // Another person, whose address only ends the same.
  await api.browser().request('/api/auth/sign-in/magic-link', {
    json: { email: 'nada@example.com', callbackURL: '/' },
  });
  expect(await api.db.select().from(verifications)).toHaveLength(2);

  expect((await remove(api.browser())).status).toBe(401);
  expect((await remove(ada)).status).toBe(200);

  expect(await slugs()).toEqual(['ada-hidden', 'bob-one']);
  const [hidden] = await api.db.select().from(games).where(eq(games.slug, 'ada-hidden'));
  expect(hidden).toMatchObject({ status: 'hidden', ownerId: null, makerKeyHash: null });
  // The emails of players go too, also those of the boss that stays.
  for (const table of [winners, prizeClaims]) {
    const emails = (await api.db.select().from(table)).map((row) => row.email);
    expect(emails).toEqual(['player@bob-one.example']);
  }
  expect(await api.db.select().from(prizes)).toHaveLength(1);
  expect(await api.db.select().from(gameDays)).toHaveLength(1);
  expect((await api.db.select().from(users)).map((user) => user.email)).toEqual([
    'bob@example.com',
  ]);
  expect(await api.db.select().from(sessions)).toHaveLength(1);
  const links = await api.db.select().from(verifications);
  expect(links.map((link) => link.value)).toEqual([expect.stringContaining('nada@example.com')]);
  expect((await ada.request('/api/my/games')).status).toBe(401);
  expect((await bob.request('/api/my/games')).status).toBe(200);
});

it('waits until Pro is canceled, so that nobody pays without an account', async () => {
  const maker = api.browser();
  await api.makeDraft(maker, 'pro-boss');
  await maker.signIn('pro@example.com');
  const [user] = await api.db.select().from(users).where(eq(users.email, 'pro@example.com'));
  const accountId = user?.id ?? '';
  const base = { accountId, occurredAt: Date.now(), reference: 'sub-1' };
  const until = Date.now() + 10 * 86_400_000;
  const save = (event: PaymentEvent) =>
    api.db.insert(paymentEvents).values({ id: event.id, accountId, event, receivedAt: new Date() });

  await save({ ...base, type: 'pro.active', id: 'paid', customerId: 'c', paidUntil: until });
  const refused = await remove(maker);
  expect(refused.status).toBe(409);
  expect(apiErrorSchema.parse(await refused.json()).error.message).toContain('cancel Pro first');
  expect(await slugs()).toContain('pro-boss');

  await save({ ...base, type: 'pro.payment-failed', id: 'failed' });
  expect((await remove(maker)).status).toBe(409);

  await save({ ...base, type: 'pro.canceled', id: 'canceled', endsAt: until });
  expect((await remove(maker)).status).toBe(200);
  expect(await slugs()).not.toContain('pro-boss');
  // We must be able to show later what was paid.
  expect(await api.db.select().from(paymentEvents)).toHaveLength(3);
});

it('takes no orders from other websites', async () => {
  const maker = api.browser();
  await maker.signIn('careful@example.com');
  const response = await api.app.request(
    'http://localhost/api/my/account',
    {
      method: 'DELETE',
      headers: {
        origin: 'https://evil.example',
        'content-type': 'text/plain',
        cookie: [...maker.cookies].map((pair) => pair.join('=')).join('; '),
      },
    },
    api.env,
  );
  expect(response.status).toBe(403);
  expect((await maker.request('/api/my/games')).status).toBe(200);
});
