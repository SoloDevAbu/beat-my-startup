import { games, paymentEvents, plays, prizeClaims, winners } from '@bms/db';
import {
  apiErrorSchema,
  myPrizeSchema,
  prizeTokenSchema,
  publicGameSchema,
  unlockedPrizeSchema,
} from '@bms/shared';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { forgetOldClaims } from './prizes.ts';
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
  await api.db.insert(plays).values({
    id,
    shareId: crypto.randomUUID(),
    gameId,
    revision: 1,
    outcome: 'win',
    score: 1_000,
    durationMs: 40_000,
    accepted: true,
    createdAt: new Date(),
    ...change,
  });
  return id;
}

const claim = (browser: Browser, playId: string, email: string) =>
  browser.request('/api/prizes/claims', { json: { playId, email } });
const agree = (browser: Browser, token: string) =>
  browser.request('/api/prizes/news', { json: { token } });
const unlock = (browser: Browser, token: string) =>
  browser.request('/api/prizes/unlock', { json: { token } });

function lastEmail(kind: string, to: string) {
  const message = api.email.outbox.findLast((m) => m.kind === kind && m.to === to);
  if (!message) throw new Error(`No ${kind} email was sent to ${to}`);
  return message;
}
const tokenFor = (to: string) =>
  prizeTokenSchema.parse({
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

  it('is not given for the public id of a win', async () => {
    const { game } = await shop('shared');
    const shareId = crypto.randomUUID();
    await play(game.id, { shareId });
    const answer = await claim(api.browser(), shareId, 'copycat@example.com');
    expect(await code(answer)).toBe('not-found');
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
  it('reach the maker only after the owner of the address says yes', async () => {
    const { maker, game } = await shop('news');
    const player = api.browser();
    const empty = 'email,agreed_at\r\n';
    await claim(player, await play(game.id), 'yes@example.com');
    const token = tokenFor('yes@example.com');
    // Not before the prize is open.
    expect((await agree(player, token)).status).toBe(404);
    const opened = unlockedPrizeSchema.parse(await (await unlock(player, token)).json());
    expect(opened.getsNews).toBe(false);
    expect(await list(maker, 'news')).toBe(empty);
    expect((await agree(player, token)).status).toBe(200);
    expect(await list(maker, 'news')).toMatch(
      /^email,agreed_at\r\n"yes@example.com",[\dT:.-]+Z\r\n$/,
    );
    expect((await stats(maker, 'news')).subscribers).toBe(1);
  });

  it('can leave the list with one click, and other links do not bring them back', async () => {
    const { maker, game } = await shop('leaving');
    const player = api.browser();
    await claim(player, await play(game.id), 'bye@example.com');
    const token = tokenFor('bye@example.com');
    await claim(player, await play(game.id), 'bye@example.com');
    const second = tokenFor('bye@example.com');
    const { dataUrl } = unlockedPrizeSchema.parse(await (await unlock(player, token)).json());
    await agree(player, token);
    expect(lastEmail('prize-code', 'bye@example.com').unsubscribeUrl).toBe(dataUrl);

    expect(await (await api.app.request(dataUrl, {}, api.env)).text()).toContain('Stop');
    expect((await stats(maker, 'leaving')).subscribers).toBe(1);
    // As a mail app does it: no cookies, no origin.
    const oneClick = await api.app.request(
      dataUrl,
      { method: 'POST', body: new URLSearchParams({ 'List-Unsubscribe': 'One-Click' }) },
      api.env,
    );
    expect(oneClick.status).toBe(200);
    await unlock(player, token);
    await unlock(player, second);
    expect((await stats(maker, 'leaving')).subscribers).toBe(0);
  });

  it('are deleted on request', async () => {
    const { maker, game } = await shop('forget');
    await claim(api.browser(), await play(game.id), 'forget@example.com');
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

  it('are deleted together with the game', async () => {
    const { maker, game } = await shop('shut-down');
    const player = api.browser();
    await claim(player, await play(game.id), 'proven@example.com');
    await unlock(player, tokenFor('proven@example.com'));
    await claim(player, await play(game.id), 'waiting@example.com');
    expect((await maker.request('/api/my/games/shut-down', { method: 'DELETE' })).ok).toBe(true);
    expect(await api.db.select().from(winners).where(eq(winners.gameId, game.id))).toEqual([]);
    expect(await api.db.select().from(prizeClaims).where(eq(prizeClaims.gameId, game.id))).toEqual(
      [],
    );
  });

  it('are forgotten after a day when nobody opens the link', async () => {
    const { game } = await shop('unopened');
    await claim(api.browser(), await play(game.id), 'old@example.com');
    await claim(api.browser(), await play(game.id), 'fresh@example.com');
    await api.db
      .update(prizeClaims)
      .set({ expiresAt: new Date(Date.now() - 1) })
      .where(eq(prizeClaims.email, 'old@example.com'));
    await forgetOldClaims(api.db);
    const left = await api.db.select().from(prizeClaims).where(eq(prizeClaims.gameId, game.id));
    expect(left.map((row) => row.email)).toEqual(['fresh@example.com']);
  });

  it('cannot become spreadsheet formulas', async () => {
    const { game } = await shop('formulas');
    for (const email of ['=cmd@example.com', '+1@example.com', '-1@example.com', 'nobody']) {
      const answer = await claim(api.browser(), await play(game.id), email);
      expect(await code(answer)).toBe('invalid-request');
    }
  });
});

describe('writing to strangers', () => {
  const status = async (playId: string, email: string) =>
    (await claim(api.browser(), playId, email)).status;

  it('is limited for each win and each address', async () => {
    const { game } = await shop('flood');
    const win = await play(game.id);
    const perWin = ['a', 'b', 'c', 'd'].map((name) => `${name}@example.com`);
    const answers: number[] = [];
    for (const email of perWin) answers.push(await status(win, email));
    expect(answers).toEqual([200, 200, 200, 429]);

    const perAddress: number[] = [];
    for (let i = 0; i < 6; i++) perAddress.push(await status(await play(game.id), 'v@example.com'));
    expect(perAddress).toEqual([200, 200, 200, 200, 200, 429]);
  });

  it('cannot lock someone out without a win', async () => {
    const { game } = await shop('lockout');
    for (let i = 0; i < 6; i++) {
      expect(await status(crypto.randomUUID(), 'target@example.com')).toBe(404);
    }
    expect(await status(await play(game.id), 'target@example.com')).toBe(200);
  });

  it('sends no text of the maker before the address is proven', async () => {
    const { game } = await shop('phishing');
    await api.db
      .update(games)
      .set({ config: { ...game.config, bossName: 'evil.example/win' } })
      .where(eq(games.id, game.id));
    await status(await play(game.id), 'calm@example.com');
    const sent = JSON.stringify(lastEmail('verify-player-email', 'calm@example.com'));
    expect(sent).not.toContain('evil.example');
    expect(sent).not.toContain('30% off');
  });
});

it('shows the code and the data link also when the email with them gets lost', async () => {
  const { game } = await shop('lost-mail');
  await claim(api.browser(), await play(game.id), 'lost@example.com');
  const token = tokenFor('lost@example.com');
  const send = vi.spyOn(api.email, 'send').mockRejectedValueOnce(new Error('Test: no email'));
  const log = vi.spyOn(console, 'error').mockImplementationOnce(() => {});
  const opened = unlockedPrizeSchema.parse(await (await unlock(api.browser(), token)).json());
  expect(opened).toMatchObject({ code: CODE, dataUrl: expect.stringContaining('/my-data/') });
  expect(log).toHaveBeenCalledOnce();
  send.mockRestore();
});

it('keeps the code that was won when the maker changes it', async () => {
  const { game, save } = await shop('changed');
  const open = async (email: string) =>
    unlockedPrizeSchema.parse(await (await unlock(api.browser(), tokenFor(email))).json()).code;
  await claim(api.browser(), await play(game.id), 'early@example.com');
  expect(await open('early@example.com')).toBe(CODE);
  await save({ label: '50% off', code: 'NEW50' });
  expect(await open('early@example.com')).toBe(CODE);
  await claim(api.browser(), await play(game.id), 'later@example.com');
  expect(await open('later@example.com')).toBe('NEW50');
});

it('refuses a prize text that is really a link', async () => {
  const { maker } = await shop('phish', { withPrize: false });
  const save = (json: unknown) =>
    maker.request('/api/my/games/phish/prize', { method: 'PUT', json });
  const response = await save({ ...prize, label: 'Verify your account: evil.com/login' });
  expect(response.status).toBe(400);
  expect(apiErrorSchema.parse(await response.json()).error.message).toContain('evil.com/login');
  for (const code of ['https://evil.example', 'evil.com']) {
    expect((await save({ ...prize, code })).status, code).toBe(400);
  }
  expect((await save({ ...prize, code: 'BOSS-30.5%' })).status).toBe(200);
});
