import { games, paymentEvents } from '@bms/db';
import {
  apiErrorSchema,
  billingSchema,
  myGameSchema,
  myGamesSchema,
  type PaymentEvent,
  paymentPageSchema,
  publicGameSchema,
} from '@bms/shared';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createTestApi } from './testing.ts';

const DAY = 86_400_000;
type Browser = ReturnType<Awaited<ReturnType<typeof createTestApi>>['browser']>;

let api: Awaited<ReturnType<typeof createTestApi>>;
beforeAll(async () => {
  api = await createTestApi();
});
afterAll(() => api.dispose());

const code = async (response: Response) => apiErrorSchema.parse(await response.json()).error.code;

/** A signed-in maker with one live game. */
async function maker(slug: string) {
  const browser = api.browser();
  await api.makeDraft(browser, slug, `https://${slug}.example/`);
  await browser.signIn(`${slug}@example.com`);
  await browser.request(`/api/my/games/${slug}/publish`, { method: 'POST' });
  const [game] = await api.db.select().from(games).where(eq(games.slug, slug));
  if (!game?.ownerId) throw new Error('The game has no owner');
  return { browser, gameId: game.id, accountId: game.ownerId };
}

const buy = (browser: Browser, json: unknown) =>
  browser.request('/api/my/billing/checkout', { json });

async function send(event: PaymentEvent) {
  const { body, headers } = await api.payments.signWebhook(event);
  return api.app.request('/api/webhooks/payments', { method: 'POST', body, headers }, api.env);
}

const billing = async (browser: Browser) =>
  billingSchema.parse(await (await browser.request('/api/my/billing')).json());
const publicGame = async (slug: string) =>
  publicGameSchema.parse(await (await api.browser().request(`/api/games/${slug}`)).json());

const proActive = (accountId: string): PaymentEvent => ({
  type: 'pro.active',
  id: crypto.randomUUID(),
  occurredAt: Date.now(),
  accountId,
  reference: `sub-${accountId}`,
  customerId: `fake-customer-${accountId}`,
  paidUntil: Date.now() + 30 * DAY,
});

describe('Launch', () => {
  it('changes nothing until the payment is confirmed, and then only this game', async () => {
    const { browser, gameId, accountId } = await maker('launch-me');
    await api.makeDraft(browser, 'other-game');
    await browser.signIn('launch-me@example.com');

    const checkout = await buy(browser, { plan: 'launch', slug: 'launch-me' });
    const { url } = paymentPageSchema.parse(await checkout.json());
    const request = api.payments.checkouts.get(url.split('/').at(-1) ?? '');
    expect(request).toMatchObject({
      purchase: { plan: 'launch', gameId },
      accountId,
      email: 'launch-me@example.com',
      successUrl: 'http://localhost/thanks?boss=launch-me',
    });
    expect((await billing(browser)).launched).toEqual([]);
    expect((await publicGame('launch-me')).showBranding).toBe(true);

    const paid: PaymentEvent = {
      type: 'launch.paid',
      id: 'evt-launch',
      occurredAt: Date.now(),
      accountId,
      reference: 'pay-launch',
      gameId,
    };
    expect((await send(paid)).status).toBe(200);
    expect(await billing(browser)).toEqual({
      pro: null,
      launched: ['launch-me'],
      canManage: false,
    });
    expect((await publicGame('launch-me')).showBranding).toBe(false);
    const other = await browser.request('/api/my/games/other-game');
    expect(myGameSchema.parse(await other.json()).plans).toEqual(['free']);

    // The service repeats events, also after a refund.
    await send(paid);
    await send({ ...paid, type: 'launch.refunded', id: 'evt-refund' });
    await send(paid);
    const saved = await api.db
      .select()
      .from(paymentEvents)
      .where(eq(paymentEvents.accountId, accountId));
    expect(saved).toHaveLength(2);
    expect((await publicGame('launch-me')).showBranding).toBe(true);
  });

  it('cannot be bought twice, for a stranger or for a game that was taken down', async () => {
    const { browser, gameId, accountId } = await maker('mine');
    const { browser: eve } = await maker('eves');
    expect(await code(await buy(api.browser(), { plan: 'pro' }))).toBe('not-signed-in');
    expect(await code(await buy(eve, { plan: 'launch', slug: 'mine' }))).toBe('not-found');
    expect(await code(await buy(browser, { plan: 'launch' }))).toBe('invalid-request');
    expect(await code(await buy(browser, { plan: 'pro', price: 1 }))).toBe('invalid-request');

    await send({
      type: 'launch.paid',
      id: 'evt-mine',
      occurredAt: 1,
      accountId,
      reference: 'pay-mine',
      gameId,
    });
    expect(await code(await buy(browser, { plan: 'launch', slug: 'mine' }))).toBe('conflict');
    await api.db.update(games).set({ status: 'hidden' }).where(eq(games.slug, 'eves'));
    expect(await code(await buy(eve, { plan: 'launch', slug: 'eves' }))).toBe('forbidden');
  });
});

describe('Pro', () => {
  it('covers every game of the account until it is refunded', async () => {
    const { browser, accountId } = await maker('pro-game');
    const { browser: eve } = await maker('not-pro');
    const active = proActive(accountId);
    await send(active);
    expect((await billing(browser)).pro?.state).toBe('active');
    expect((await billing(eve)).pro).toBeNull();
    expect((await publicGame('pro-game')).showBranding).toBe(false);
    expect((await publicGame('not-pro')).showBranding).toBe(true);
    const list = await browser.request('/api/my/games');
    expect(myGamesSchema.parse(await list.json()).maxPublished).toBe(25);
    expect(await code(await buy(browser, { plan: 'pro' }))).toBe('conflict');
    expect(await code(await buy(browser, { plan: 'launch', slug: 'pro-game' }))).toBe('conflict');

    const { reference } = active;
    const occurredAt = active.occurredAt + 1;
    const endsAt = active.occurredAt + DAY;
    await send({ type: 'pro.canceled', id: 'evt-end', occurredAt, accountId, reference, endsAt });
    expect(await code(await buy(browser, { plan: 'pro' }))).toBe('conflict');
    expect((await buy(browser, { plan: 'launch', slug: 'pro-game' })).status).toBe(200);
    await send({ type: 'pro.refunded', id: 'evt-pro-refund', occurredAt, accountId, reference });
    expect((await billing(browser)).pro).toBeNull();
    expect((await publicGame('pro-game')).showBranding).toBe(true);
  });

  it('allows more live games, and leaves them live when Pro ends', async () => {
    const { browser, accountId } = await maker('many-1');
    for (const slug of ['many-2', 'many-3', 'many-4'])
      await api.makeDraft(browser, slug, `https://${slug}.example/`);
    await browser.signIn('many-1@example.com');
    const publish = (slug: string) =>
      browser.request(`/api/my/games/${slug}/publish`, { method: 'POST' });
    await publish('many-2');
    await publish('many-3');
    expect(await code(await publish('many-4'))).toBe('plan-required');
    const active = proActive(accountId);
    await send(active);
    expect((await publish('many-4')).status).toBe(200);
    await send({
      type: 'pro.refunded',
      id: 'evt-many',
      occurredAt: active.occurredAt + 1,
      accountId,
      reference: active.reference,
    });
    expect((await publicGame('many-4')).showBranding).toBe(true);
  });

  it('opens the subscription page only for the person who pays', async () => {
    const { browser, accountId } = await maker('portal');
    const open = (who: Browser) => who.request('/api/my/billing/portal', { method: 'POST' });
    expect((await open(api.browser())).status).toBe(401);
    expect((await open(browser)).status).toBe(404);
    await send(proActive(accountId));
    const { url } = paymentPageSchema.parse(await (await open(browser)).json());
    expect(url).toContain(accountId);
  });
});

it('ignores webhooks with a wrong signature', async () => {
  const { accountId } = await maker('forged');
  const event = proActive(accountId);
  const { headers } = await api.payments.signWebhook(event);
  const body = JSON.stringify({ ...event, paidUntil: Date.now() + 9_999 * DAY });
  const response = await api.app.request(
    '/api/webhooks/payments',
    { method: 'POST', body, headers },
    api.env,
  );
  expect(response.status).toBe(401);
  expect(
    await api.db.select().from(paymentEvents).where(eq(paymentEvents.accountId, accountId)),
  ).toEqual([]);
});

it('shows the "Sponsored" label only while the week runs', async () => {
  await maker('sponsored');
  const until = (time: number) =>
    api.db
      .update(games)
      .set({ sponsoredUntil: new Date(time) })
      .where(eq(games.slug, 'sponsored'));
  expect((await publicGame('sponsored')).sponsored).toBe(false);
  await until(Date.now() + DAY);
  expect((await publicGame('sponsored')).sponsored).toBe(true);
  await until(Date.now() - 1);
  expect((await publicGame('sponsored')).sponsored).toBe(false);
});

it('never offers the fake payment pages on a real address', async () => {
  const { browser, accountId } = await maker('fake-pages');
  await send(proActive(accountId));
  const path = `/api/dev/payments/portal/fake-customer-${accountId}`;
  expect((await browser.request(path)).status).toBe(200);
  const real = await api.app.request(`https://bms.example${path}`, {}, api.env);
  expect(real.status).toBe(404);
  const site = { host: 'a.example', html: '' };
  const init = { method: 'POST', body: JSON.stringify(site) };
  const sites = await api.app.request('https://bms.example/api/dev/sites', init, api.env);
  expect(sites.status).toBe(404);
});
