import { games, paymentEvents, plays, prizeClaims, winners } from '@bms/db';
import {
  apiErrorSchema,
  myPrizeSchema,
  publicGameSchema,
  unlockedPrizeSchema,
  unlockPrizeSchema,
} from '@bms/shared';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createTestApi } from './testing.ts';

const CODE = 'SECRET-BOSS-30';
const prize = { label: '30% off', code: CODE };
type Browser = ReturnType<Awaited<ReturnType<typeof createTestApi>>['browser']>;

let api: Awaited<ReturnType<typeof createTestApi>>;
beforeAll(async () => {
  api = await createTestApi();
});
afterAll(() => api.dispose());

const code = async (response: Response) => apiErrorSchema.parse(await response.json()).error.code;

/** A live game of a signed-in maker, with Launch, a proven site and a prize unless changed. */
async function shop(slug: string, { launch = true, official = true, withPrize = true } = {}) {
  const maker = api.browser();
  await api.makeDraft(maker, slug);
  await maker.signIn(`${slug}@example.com`);
  await maker.request(`/api/my/games/${slug}/publish`, { method: 'POST' });
  const [game] = await api.db
    .update(games)
    .set({ official })
    .where(eq(games.slug, slug))
    .returning();
  if (!game?.ownerId) throw new Error('The game has no owner');
  if (launch) {
    const event = {
      type: 'launch.paid',
      id: `evt-${slug}`,
      occurredAt: 1,
      accountId: game.ownerId,
      reference: `pay-${slug}`,
      gameId: game.id,
    } as const;
    await api.db
      .insert(paymentEvents)
      .values({ id: event.id, accountId: game.ownerId, event, receivedAt: new Date() });
  }
  const save = (json: unknown = prize) =>
    maker.request(`/api/my/games/${slug}/prize`, { method: 'PUT', json });
  if (withPrize) expect((await save()).status).toBe(200);
  return { maker, game, save };
}

async function play(gameId: string, change: Partial<typeof plays.$inferInsert> = {}) {
  const id = crypto.randomUUID();
  await api.db
    .insert(plays)
    .values({ id, gameId, outcome: 'win', accepted: true, createdAt: new Date(), ...change });
  return id;
}

const claim = (browser: Browser, playId: string, email: string, wantsNews = false) =>
  browser.request('/api/prizes/claims', { json: { playId, email, wantsNews } });
const unlock = (browser: Browser, token: string) =>
  browser.request('/api/prizes/unlock', { json: { token } });

function lastEmail(kind: string, to: string) {
  const message = api.email.outbox.findLast((m) => m.kind === kind && m.to === to);
  if (!message) throw new Error(`No ${kind} email was sent to ${to}`);
  return message;
}
const tokenFor = (to: string) =>
  unlockPrizeSchema.parse({
    token: /\/prize#(\S+)/.exec(lastEmail('verify-player-email', to).text)?.[1],
  }).token;

const stats = async (maker: Browser, slug: string) =>
  myPrizeSchema.parse(await (await maker.request(`/api/my/games/${slug}/prize`)).json());
const list = async (maker: Browser, slug: string) =>
  (await maker.request(`/api/my/games/${slug}/emails.csv`)).text();

describe('the code', () => {
  it('leaves the server only after the win and the email are both proven', async () => {
    const { maker, game } = await shop('secret');
    const player = api.browser();
    const seen: string[] = [];
    const look = async (response: Response) => {
      const text = await response.text();
      seen.push(text);
      return text;
    };
    const shown = await look(await player.request('/api/games/secret'));
    expect(publicGameSchema.parse(JSON.parse(shown))).toMatchObject({
      hasPrize: true,
      prizeLabel: '30% off',
    });
    await look(await player.request('/g/secret'));
    const playId = await play(game.id);
    await look(await claim(player, playId, 'Winner@Example.com'));
    await look(await unlock(player, 'f'.repeat(64)));
    await look(await player.request('/api/my/games/secret/prize'));
    seen.push(JSON.stringify(lastEmail('verify-player-email', 'winner@example.com')));
    expect(seen.join()).not.toContain(CODE);

    const opened = await unlock(player, tokenFor('winner@example.com'));
    expect(unlockedPrizeSchema.parse(await opened.json()).code).toBe(CODE);
    expect(lastEmail('prize-code', 'winner@example.com').text).toContain(CODE);
    expect(await stats(maker, 'secret')).toEqual({ prize, winners: 1, subscribers: 0 });
  });

  it.each([
    ['a loss', { outcome: 'lose' }],
    ['a win that failed the checks', { accepted: false }],
    ['a win from two days ago', { createdAt: new Date(Date.now() - 2 * 86_400_000) }],
  ] as const)('is not given for %s', async (name, change) => {
    const { game } = await shop(`no-${name.replaceAll(' ', '-')}`);
    const before = api.email.outbox.length;
    const answer = await claim(api.browser(), await play(game.id, change), 'loser@example.com');
    expect(await code(answer)).toBe('not-found');
    expect(api.email.outbox).toHaveLength(before);
  });

  it('is not given for an invented win', async () => {
    const answer = await claim(api.browser(), crypto.randomUUID(), 'x@example.com');
    expect(await code(answer)).toBe('not-found');
  });

  it('stops working when the prize, the plan or the game is gone', async () => {
    const { maker, game } = await shop('closing');
    const player = api.browser();
    await claim(player, await play(game.id), 'late@example.com');
    const token = tokenFor('late@example.com');
    const available = async () => (await unlock(player, token)).status;

    await maker.request('/api/my/games/closing/unpublish', { method: 'POST' });
    expect(await available()).toBe(404);
    await maker.request('/api/my/games/closing/publish', { method: 'POST' });
    const event = {
      type: 'launch.refunded',
      id: 'evt-closing-refund',
      occurredAt: 2,
      accountId: game.ownerId ?? '',
      reference: 'pay-closing',
      gameId: game.id,
    } as const;
    const { id, accountId } = event;
    await api.db.insert(paymentEvents).values({ id, accountId, event, receivedAt: new Date() });
    expect(await available()).toBe(404);
    await api.db.delete(paymentEvents).where(eq(paymentEvents.id, id));
    await maker.request('/api/my/games/closing/prize', { method: 'DELETE' });
    expect(await available()).toBe(404);
    expect((await claim(player, await play(game.id), 'late@example.com')).status).toBe(404);
  });

  it('is not given with an old link', async () => {
    const { game } = await shop('expired');
    await claim(api.browser(), await play(game.id), 'slow@example.com');
    await api.db.update(prizeClaims).set({ expiresAt: new Date(Date.now() - 1) });
    expect((await unlock(api.browser(), tokenFor('slow@example.com'))).status).toBe(404);
  });
});

it('gives one prize per email and one per win', async () => {
  const { maker, game } = await shop('once');
  const player = api.browser();
  const first = await play(game.id);
  // Two addresses for the same win, both asked before either is proven.
  await claim(player, first, 'one@example.com');
  await claim(player, first, 'two@example.com');
  expect((await unlock(player, tokenFor('one@example.com'))).status).toBe(200);
  expect(await code(await unlock(player, tokenFor('two@example.com')))).toBe('conflict');
  expect(await code(await claim(player, first, 'three@example.com'))).toBe('conflict');
  // The same person may look again, also after another win.
  expect((await unlock(player, tokenFor('one@example.com'))).status).toBe(200);
  await claim(player, await play(game.id), 'one@example.com');
  expect((await unlock(player, tokenFor('one@example.com'))).status).toBe(200);
  expect((await stats(maker, 'once')).winners).toBe(1);
});

describe('setting a prize', () => {
  it('needs the plan and proof of the site', async () => {
    const free = await shop('free-prize', { launch: false, withPrize: false });
    expect(await code(await free.save())).toBe('plan-required');
    const unproven = await shop('unproven', { official: false, withPrize: false });
    expect(await code(await unproven.save())).toBe('domain-not-verified');
    const { save } = await shop('strict', { withPrize: false });
    for (const wrong of [{ label: '', code: 'A' }, { label: 'x', code: 'two words' }, {}]) {
      expect(await code(await save(wrong))).toBe('invalid-request');
    }
  });

  it('is only for the maker of the game', async () => {
    await shop('guarded');
    const { maker: eve } = await shop('eve-shop');
    for (const browser of [eve, api.browser()]) {
      const path = '/api/my/games/guarded';
      const answers = [
        await browser.request(`${path}/prize`),
        await browser.request(`${path}/prize`, { method: 'PUT', json: prize }),
        await browser.request(`${path}/prize`, { method: 'DELETE' }),
        await browser.request(`${path}/emails.csv`),
      ];
      expect(answers.map((answer) => answer.status)).toEqual([404, 404, 404, 404]);
    }
  });
});

describe('player emails', () => {
  it('reach the maker only with consent that was given by the owner of the address', async () => {
    const { maker, game } = await shop('news');
    const player = api.browser();
    await claim(player, await play(game.id), 'yes@example.com', true);
    expect(await list(maker, 'news')).toBe('email,agreed_at\r\n');
    await unlock(player, tokenFor('yes@example.com'));
    await claim(player, await play(game.id), 'no@example.com', false);
    await unlock(player, tokenFor('no@example.com'));
    expect(await list(maker, 'news')).toMatch(
      /^email,agreed_at\r\n"yes@example.com",[\dT:.-]+Z\r\n$/,
    );
    // A stranger ticks the box for someone who said no, but cannot open the link.
    await claim(api.browser(), await play(game.id), 'no@example.com', true);
    expect(await list(maker, 'news')).not.toContain('no@example.com');
  });

  it('can leave the list with one click, and a used link does not bring them back', async () => {
    const { maker, game } = await shop('leaving');
    const player = api.browser();
    await claim(player, await play(game.id), 'bye@example.com', true);
    const token = tokenFor('bye@example.com');
    await unlock(player, token);
    expect((await stats(maker, 'leaving')).subscribers).toBe(1);

    const { unsubscribeUrl = '' } = lastEmail('prize-code', 'bye@example.com');
    expect(await (await api.app.request(unsubscribeUrl, {}, api.env)).text()).toContain('Stop');
    expect((await stats(maker, 'leaving')).subscribers).toBe(1);
    // As a mail app does it: no cookies, no origin.
    const oneClick = await api.app.request(
      unsubscribeUrl,
      { method: 'POST', body: new URLSearchParams({ 'List-Unsubscribe': 'One-Click' }) },
      api.env,
    );
    expect(oneClick.status).toBe(200);
    await unlock(player, token);
    expect((await stats(maker, 'leaving')).subscribers).toBe(0);
  });

  it('are deleted on request', async () => {
    const { maker, game } = await shop('forget');
    await claim(api.browser(), await play(game.id), 'forget@example.com', true);
    const token = tokenFor('forget@example.com');
    await unlock(api.browser(), token);
    const { unsubscribeUrl = '' } = lastEmail('prize-code', 'forget@example.com');
    const body = new URLSearchParams({ action: 'delete' });
    await api.app.request(unsubscribeUrl, { method: 'POST', body }, api.env);
    expect(await stats(maker, 'forget')).toMatchObject({ winners: 0, subscribers: 0 });
    const left = [
      ...(await api.db.select().from(winners).where(eq(winners.gameId, game.id))),
      ...(await api.db.select().from(prizeClaims).where(eq(prizeClaims.gameId, game.id))),
    ];
    expect(left).toEqual([]);
    expect((await unlock(api.browser(), token)).status).toBe(404);
    expect((await api.app.request(unsubscribeUrl, {}, api.env)).status).toBe(404);
  });

  it('cannot be used to flood an address or to put a formula in the list', async () => {
    const { game } = await shop('flood');
    const statuses: number[] = [];
    for (let i = 0; i < 6; i++) {
      statuses.push((await claim(api.browser(), await play(game.id), 'v@example.com')).status);
    }
    expect(statuses).toEqual([200, 200, 200, 200, 200, 429]);
    for (const email of ['=cmd@example.com', '+1@example.com', '-1@example.com', 'nobody']) {
      const answer = await claim(api.browser(), await play(game.id), email);
      expect(await code(answer)).toBe('invalid-request');
    }
  });
});
