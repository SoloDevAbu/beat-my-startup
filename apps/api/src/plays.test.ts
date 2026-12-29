import { gameDays, games, paymentEvents, plays } from '@bms/db';
import {
  apiErrorSchema,
  gameStatsSchema,
  myGamesSchema,
  type PlayStats,
  playReceiptSchema,
  playSessionSchema,
} from '@bms/shared';
import { eq } from 'drizzle-orm';
import { afterAll, afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest';
import { createPlayToken, readPlayToken } from './play-token.ts';
import { createTestApi } from './testing.ts';

let api: Awaited<ReturnType<typeof createTestApi>>;
let maker: ReturnType<typeof api.browser>;
beforeAll(async () => {
  api = await createTestApi();
  maker = api.browser();
  await api.makeDraft(maker, 'boss');
  await maker.signIn('maker@example.com');
});
beforeEach(async () => {
  await api.db.delete(plays);
  await api.db.delete(gameDays);
  await api.db.update(games).set({ status: 'published' });
});
afterEach(() => vi.useRealTimers());
afterAll(() => api.dispose());

const win: PlayStats = {
  outcome: 'win',
  durationMs: 40_000,
  bossDamagePermille: 1_000,
  stageReached: 3,
  hitsTaken: 1,
  dashes: 10,
};
const loss: PlayStats = { ...win, outcome: 'lose', bossDamagePermille: 500 };

const start = async (player: ReturnType<typeof api.browser>, revision = 1) =>
  player.request('/api/games/boss/sessions', { json: { revision } });
/** Starts a fight and lets the clock run for as long as it takes. */
async function fight(player: ReturnType<typeof api.browser>, waitMs = 41_000) {
  const session = playSessionSchema.parse(await (await start(player)).json());
  vi.useFakeTimers({ toFake: ['Date'], now: Date.now() + waitMs });
  return session;
}
const submit = (player: ReturnType<typeof api.browser>, token: string, stats: PlayStats) =>
  player.request('/api/plays', { json: { token, stats } });
const code = async (response: Response) => apiErrorSchema.parse(await response.json()).error.code;
const counters = async () => {
  const response = await maker.request('/api/my/games/boss/stats');
  return gameStatsSchema.parse(await response.json()).total;
};

it('scores a fight and shows it in the stats of the maker', async () => {
  const player = api.browser();
  const first = await fight(player);
  const receipt = playReceiptSchema.parse(await (await submit(player, first.token, win)).json());
  expect(receipt).toMatchObject({ outcome: 'win', accepted: true, score: 8_500 });
  expect(receipt.shareId).not.toBe(receipt.playId);
  vi.useRealTimers();
  const second = await fight(player);
  await submit(player, second.token, loss);
  expect(second.seed).not.toBe(first.seed);

  expect(await counters()).toEqual({ plays: 2, wins: 1, shares: 0 });
  const list = myGamesSchema.parse(await (await maker.request('/api/my/games')).json());
  expect(list.games[0]?.total).toEqual({ plays: 2, wins: 1, shares: 0 });
});

it('shows the numbers per day with Pro only', async () => {
  const [game] = await api.db.select().from(games);
  const row = { gameId: game?.id ?? '', wins: 0, shares: 0 };
  const day = (n: number) => `2026-11-${String(n).padStart(2, '0')}`;
  // Single inserts, because a statement can hold only 100 values.
  for (let n = 1; n <= 30; n++)
    await api.db.insert(gameDays).values({ ...row, day: day(n), plays: n });
  await api.db.insert(gameDays).values({ ...row, day: '2026-12-01', plays: 5 });
  const stats = async () =>
    gameStatsSchema.parse(await (await maker.request('/api/my/games/boss/stats')).json());
  expect(await stats()).toEqual({ total: { plays: 470, wins: 0, shares: 0 }, days: null });

  // The numbers of another game must never be in there.
  await api.makeDraft(api.browser(), 'other-boss');
  const [other] = await api.db.select().from(games).where(eq(games.slug, 'other-boss'));
  const otherId = other?.id ?? '';
  await api.db.insert(gameDays).values({ ...row, gameId: otherId, day: '2026-12-09', plays: 9 });

  const accountId = game?.ownerId ?? '';
  const base = { accountId, occurredAt: Date.now() };
  await api.db.insert(paymentEvents).values({
    id: 'launch',
    accountId,
    event: { ...base, type: 'launch.paid', id: 'launch', reference: 'pay', gameId: row.gameId },
    receivedAt: new Date(),
  });
  expect((await stats()).days).toBeNull();
  await api.db.insert(paymentEvents).values({
    id: 'pro',
    accountId,
    event: {
      ...base,
      type: 'pro.active',
      id: 'pro',
      reference: 'sub',
      customerId: 'customer',
      paidUntil: Date.now() + 86_400_000,
    },
    receivedAt: new Date(),
  });
  const { days, total } = await stats();
  expect(total.plays).toBe(470);
  expect(days).toHaveLength(30);
  expect(days?.[0]).toEqual({ day: '2026-12-01', plays: 5, wins: 0, shares: 0 });
  expect(days?.at(-1)?.day).toBe('2026-11-02');
  await api.db.delete(paymentEvents);
  await api.db.delete(games).where(eq(games.id, otherId));
  // Nobody else gets them.
  const stranger = api.browser();
  await stranger.signIn('other@example.com');
  expect((await stranger.request('/api/my/games/boss/stats')).status).toBe(404);
});

it('counts one session once, however often it is sent', async () => {
  const player = api.browser();
  const { token } = await fight(player);
  const answers = await Promise.all([1, 2, 3].map(() => submit(player, token, loss)));
  // Sending a better result later must not replace the first one.
  answers.push(await submit(player, token, win));
  const receipts = await Promise.all(answers.map((r) => r.json()));
  for (const receipt of receipts) expect(receipt).toEqual(receipts[0]);
  expect(playReceiptSchema.parse(receipts[0]).outcome).toBe('lose');
  // Also when the page tries again much later.
  vi.setSystemTime(Date.now() + 2 * 3_600_000);
  expect(await (await submit(player, token, loss)).json()).toEqual(receipts[0]);
  vi.useRealTimers();
  expect(await counters()).toEqual({ plays: 1, wins: 0, shares: 0 });
});

it('keeps an impossible result out of the stats', async () => {
  const player = api.browser();
  const { token } = await fight(player, 5_000);
  const receipt = playReceiptSchema.parse(await (await submit(player, token, win)).json());
  expect(receipt.accepted).toBe(false);
  expect(await counters()).toEqual({ plays: 0, wins: 0, shares: 0 });
});

it('refuses tokens that are old, changed or signed with another secret', async () => {
  const player = api.browser();
  const { token } = await fight(player, 60 * 60_000 + 1);
  expect(await code(await submit(player, token, win))).toBe('invalid-request');
  vi.useRealTimers();

  const fresh = await fight(player);
  const claims = await readPlayToken(api.env, fresh.token);
  if (!claims) throw new Error('A fresh token must be readable');
  const real = { ...api.env, SERVICES: 'real', PLAY_SESSION_SECRET: 'another' };
  const [payload = '', signature = ''] = fresh.token.split('.');
  const longer = btoa(JSON.stringify({ ...claims, issuedAt: 0 })).replaceAll('=', '');
  const forged = [
    await createPlayToken(real, claims),
    `${longer}.${signature}`,
    `${payload}.`,
    `${payload}.${signature.slice(1)}`,
    'a.b',
  ];
  for (const bad of forged) {
    expect(await code(await submit(player, bad, win))).toBe('invalid-request');
  }
  await expect(createPlayToken({ ...api.env, SERVICES: 'real' }, claims)).rejects.toThrow(
    'must be set',
  );
});

it('never accepts a score from the browser', async () => {
  const player = api.browser();
  const { token } = await fight(player);
  const response = await player.request('/api/plays', { json: { token, stats: win, score: 1 } });
  expect(response.status).toBe(400);
});

it('starts and saves fights for published games only', async () => {
  const player = api.browser();
  expect(await code(await start(player, 2))).toBe('conflict');
  const { token } = await fight(player);
  await api.db.update(games).set({ status: 'hidden' }).where(eq(games.slug, 'boss'));
  expect((await start(player)).status).toBe(404);
  expect((await submit(player, token, win)).status).toBe(404);
  expect((await player.request('/api/games/boss/shares', { method: 'POST' })).status).toBe(404);
});

it('limits fights per visitor', async () => {
  const player = api.browser();
  const statuses: number[] = [];
  for (let i = 0; i < 61; i++) statuses.push((await start(player)).status);
  expect(statuses.filter((status) => status === 200)).toHaveLength(60);
  expect(statuses.at(-1)).toBe(429);
  expect((await start(api.browser())).status).toBe(200);
});

it('counts shares, but only a few from one visitor', async () => {
  const fan = api.browser();
  for (let i = 0; i < 8; i++) {
    const response = await fan.request('/api/games/boss/shares', { method: 'POST' });
    expect(response.status).toBe(200);
  }
  await api.browser().request('/api/games/boss/shares', { method: 'POST' });
  expect(await counters()).toEqual({ plays: 0, wins: 0, shares: 6 });
});

it('removes plays and counters together with the game', async () => {
  const owner = api.browser();
  await api.makeDraft(owner, 'short-lived');
  await api.db.update(games).set({ status: 'published' });
  await owner.request('/api/games/short-lived/shares', { method: 'POST' });
  expect(await api.db.select().from(gameDays)).toHaveLength(1);
  await owner.request('/api/my/games/short-lived', { method: 'DELETE' });
  expect(await api.db.select().from(gameDays)).toHaveLength(0);
});
