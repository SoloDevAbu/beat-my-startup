import { createDb, games, plays } from '@bms/db';
import { leaderboardSchema } from '@bms/shared';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, expect, it } from 'vitest';
import { findLeaderboard } from './scores.ts';
import { createTestApi } from './testing.ts';

let api: Awaited<ReturnType<typeof createTestApi>>;
let gameId: string;
beforeAll(async () => {
  api = await createTestApi();
  await api.makeDraft(api.browser(), 'boss');
  await api.makeDraft(api.browser(), 'other');
  const [game] = await api.db.select().from(games).where(eq(games.slug, 'boss'));
  gameId = game?.id ?? '';
});
beforeEach(async () => {
  await api.db.delete(plays);
  await api.db.update(games).set({ status: 'published' });
});
afterAll(() => api.dispose());

async function addPlay(change: Partial<typeof plays.$inferInsert> = {}) {
  const play = {
    id: crypto.randomUUID(),
    shareId: crypto.randomUUID(),
    gameId,
    revision: 1,
    outcome: 'win' as const,
    score: 8_500,
    durationMs: 40_000,
    accepted: true,
    createdAt: new Date(),
    ...change,
  };
  await api.db.insert(plays).values(play);
  return play;
}
const get = (path: string) => api.browser().request(path);
const board = async () =>
  leaderboardSchema.parse(await (await get('/api/games/boss/leaderboard')).json()).entries;
const nameIt = (playId: string, name: string, player = api.browser()) =>
  player.request('/api/plays/name', { json: { playId, name } });
const picture = async (query: string) =>
  Buffer.from(await (await get(`/api/games/boss/card.png${query}`)).arrayBuffer()).toString('hex');

it('puts a player on the board with the id that only they have', async () => {
  const play = await addPlay();
  expect(await board()).toEqual([]);
  expect((await nameIt(play.shareId, 'Thief')).status).toBe(404);
  expect((await nameIt(play.id, ' Ada ')).status).toBe(200);
  const response = await get('/api/games/boss/leaderboard');
  const text = await response.text();
  expect(JSON.parse(text)).toEqual({ entries: [{ name: 'Ada', score: 8_500, outcome: 'win' }] });
  expect(text).not.toContain(play.id);
});

it('shows the best fight of each name, and at most ten', async () => {
  for (let i = 0; i < 12; i++) await addPlay({ playerName: `Player ${i}`, score: i });
  await addPlay({ playerName: 'ada', score: 200 });
  await addPlay({ playerName: 'Ada', score: 300 });
  await addPlay({ playerName: 'Cheater', score: 9_000, accepted: false });
  await addPlay({ score: 9_000 });
  const entries = await board();
  expect(entries).toHaveLength(10);
  expect(entries.slice(0, 3).map(({ name }) => name)).toEqual(['Ada', 'Player 11', 'Player 10']);
});

it.each([
  ['Ada', 'ADA'],
  ['Émile', 'ÉMILE'],
])('still shows the others when %s has hundreds of fights', async (name, other) => {
  for (let i = 0; i < 120; i++) {
    await addPlay({ playerName: i % 2 ? name : other, score: 5_000 + i });
  }
  await addPlay({ playerName: 'Grace', score: 10 });
  expect((await board()).map(({ name }) => name)).toEqual([name, 'Grace']);
});

it('reads only named fights, so that a flood of other fights cannot slow it down', async () => {
  const queries: { text: string; values: unknown[] }[] = [];
  const DB = {
    prepare(text: string) {
      const statement = api.env.DB.prepare(text);
      const bind = (...values: unknown[]) => {
        queries.push({ text, values });
        return statement.bind(...values);
      };
      return { bind };
    },
  } as unknown as D1Database;
  await findLeaderboard(createDb(DB), 'boss');
  const [query] = queries;
  const plan = await api.env.DB.prepare(`EXPLAIN QUERY PLAN ${query?.text}`)
    .bind(...(query?.values ?? []))
    .all();
  expect(JSON.stringify(plan.results)).toContain('USING INDEX plays_leaderboard');
  expect(JSON.stringify(plan.results)).not.toContain('TEMP B-TREE');
});

it('refuses names that insult, advertise or are too long', async () => {
  const play = await addPlay();
  for (const name of ['you idiot', 'buy at evil.com', 'x'.repeat(17), '  ', 'a\u202eb']) {
    expect((await nameIt(play.id, name)).status, name).toBe(400);
  }
  expect(await board()).toEqual([]);
});

it('names no refused result and no fight of a hidden game', async () => {
  const refused = await addPlay({ accepted: false });
  expect((await nameIt(refused.id, 'Ada')).status).toBe(404);
  const play = await addPlay();
  await api.db.update(games).set({ status: 'hidden' });
  expect((await nameIt(play.id, 'Ada')).status).toBe(404);
  expect((await get('/api/games/boss/leaderboard')).status).toBe(404);
});

it('stops a visitor who tries many names', async () => {
  const player = api.browser();
  const play = await addPlay();
  const statuses: number[] = [];
  for (let i = 0; i < 31; i++) statuses.push((await nameIt(play.id, `Name ${i}`, player)).status);
  expect(statuses.slice(0, 30).every((status) => status === 200)).toBe(true);
  expect(statuses[30]).toBe(429);
});

it('shows the score of a shared fight, and never its secret id', async () => {
  const play = await addPlay({ playerName: 'Ada <3' });
  const page = await (await get(`/g/boss?play=${play.shareId}`)).text();
  expect(page).toContain('<title>Ada &lt;3 scored 8,500 against The Deadline');
  expect(page).toContain('rel="canonical" href="http://localhost/g/boss"');
  expect(page).toContain(
    `property="og:url" content="http://localhost/g/boss?play=${play.shareId}"`,
  );
  expect(page).toContain(`/card.png?v=1&amp;play=${play.shareId}"`);
  expect(page).toContain('<p>Ada &lt;3 scored 8,500 points. Can you beat that?</p>');
  expect(page).toContain(
    'id="dare-data">{"slug":"boss","name":"Ada \\u003c3","score":8500}</script>',
  );
  expect(page).not.toContain(play.id);
  expect(await picture(`?play=${play.shareId}`)).not.toBe(await picture(''));
});

it('shows the normal preview when the fight is unknown, refused or of another game', async () => {
  const [other] = await api.db.select().from(games).where(eq(games.slug, 'other'));
  const refused = await addPlay({ accepted: false });
  const elsewhere = await addPlay({ gameId: other?.id ?? '' });
  const secret = await addPlay();
  const normal = await picture('');
  for (const id of [refused.shareId, elsewhere.shareId, secret.id, '"><script>']) {
    const query = `?play=${encodeURIComponent(id)}`;
    const page = await (await get(`/g/boss${query}`)).text();
    expect(page).toContain('<title>Can you beat The Deadline?');
    expect(page).not.toContain(id);
    expect(page).not.toContain('dare-data');
    expect(await picture(query)).toBe(normal);
  }
});
