import { aiCalls, gameDays, games, plays } from '@bms/db';
import { MERGE_RULES_VERSION } from '@bms/game/merge-rules';
import { MERGE_SKILLS, simulateMerge } from '@bms/game/merge-testing';
import {
  apiErrorSchema,
  createdGameSchema,
  type GameConfig,
  isMerge,
  type MergeConfig,
  type MergeMove,
  playReceiptSchema,
  playSessionSchema,
  publicGameSchema,
} from '@bms/shared';
import { DEMO_MERGES } from '@bms/shared/demo-merges';
import { sampleBoss } from '@bms/shared/testing';
import { eq } from 'drizzle-orm';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createTestApi } from './testing.ts';

let api: Awaited<ReturnType<typeof createTestApi>>;
let maker: ReturnType<typeof api.browser>;
const { config } = DEMO_MERGES.music;

beforeAll(async () => {
  api = await createTestApi();
  maker = api.browser();
  await api.makeDraft(maker, 'puzzle');
  await api.makeDraft(maker, 'boss');
  await maker.signIn('maker@example.com');
});
beforeEach(async () => {
  await api.db.delete(plays);
  await api.db.delete(gameDays);
  await api.db.update(games).set({ status: 'published', revision: 1, config: sampleBoss });
  await api.db.update(games).set({ config }).where(eq(games.slug, 'puzzle'));
});
afterEach(() => vi.useRealTimers());
afterAll(() => api.dispose());

const errorOf = async (response: Response) =>
  apiErrorSchema.parse(await response.json()).error.code;

describe('making a merge game', () => {
  const make = async (json: object) => {
    const response = await api.browser().request('/api/games', { json });
    expect(response.status).toBe(201);
    const { slug } = createdGameSchema.parse(await response.json());
    const [game] = await api.db.select().from(games).where(eq(games.slug, slug));
    if (!game || !isMerge(game.config)) throw new Error('not a merge game');
    return game.config;
  };

  it('picks the pictures from the website, or from the category it came with', async () => {
    const url = 'taskly.example';
    api.pages.set('https://taskly.example/', '<title>Taskly | To-do lists for teams</title>');
    expect(await make({ url, kind: 'merge' })).toMatchObject({
      productName: 'Taskly',
      set: 'productivity',
    });
    expect(await make({ url, kind: 'merge', category: 'Music' })).toMatchObject({ set: 'music' });
  });

  it('keeps the words of the AI for the same site, but apart from its boss and per category', async () => {
    const url = 'taskly.example';
    const first = await make({ url, kind: 'merge' });
    expect(first.names).toContain('Board of doom');
    await api.browser().request('/api/games', { json: { url } });
    const calls = async () => (await api.db.select().from(aiCalls)).length;
    const before = await calls();
    expect(await make({ url, kind: 'merge' })).toEqual(first);
    expect(await calls()).toBe(before);
    // Our own words this time, because the sample answer is about another set.
    const drums = await make({ url, kind: 'merge', category: 'music' });
    expect(drums.names).toContain('Drum kit');
    expect(await calls()).toBeGreaterThan(before);
    expect(await make({ url, kind: 'merge' })).toEqual(first);
  });

  it('refuses another kind of game', async () => {
    const json = { url: 'taskly.example', kind: 'chess' };
    expect((await api.browser().request('/api/games', { json })).status).toBe(400);
  });
});

describe('editing a merge game', () => {
  const save = (slug: string, next: GameConfig) =>
    maker.request(`/api/my/games/${slug}`, { method: 'PUT', json: { revision: 1, config: next } });
  const rename = (name: string): MergeConfig => ({
    ...config,
    names: config.names.map((old, i) => (i === 3 ? name : old)),
  });

  it('saves new names and refuses rude ones and links', async () => {
    expect((await save('puzzle', rename('Garage band'))).status).toBe(200);
    const game = publicGameSchema.parse(await (await maker.request('/api/games/puzzle')).json());
    expect(game.config).toEqual(rename('Garage band'));
    for (const bad of ['You idiot', 'evil.com']) {
      await api.db.update(games).set({ revision: 1 });
      expect((await save('puzzle', rename(bad))).status).toBe(400);
    }
  });

  it('keeps the kind of a game', async () => {
    expect((await save('puzzle', sampleBoss)).status).toBe(400);
    expect((await save('boss', config)).status).toBe(400);
  });
});

describe('playing a merge game', () => {
  const player = () => api.browser();
  type Player = ReturnType<typeof player>;
  const session = async (who: Player, slug = 'puzzle') =>
    playSessionSchema.parse(
      await (await who.request(`/api/games/${slug}/sessions`, { json: { revision: 1 } })).json(),
    );
  const submit = (who: Player, json: object) => who.request('/api/plays', { json });
  const later = (ms: number) => vi.useFakeTimers({ toFake: ['Date'], now: Date.now() + ms });
  const play = (seed: number) => {
    const { moves, ...stats } = simulateMerge(seed, MERGE_SKILLS.average, config.difficulty);
    return { stats, moves, rules: MERGE_RULES_VERSION };
  };

  it('plays it again on the server to find the score', async () => {
    const who = player();
    const { token, seed } = await session(who);
    const { stats, moves, rules } = play(seed);
    later(stats.durationMs);
    const receipt = playReceiptSchema.parse(
      await (await submit(who, { token, rules, moves })).json(),
    );
    expect(receipt).toMatchObject({ outcome: stats.outcome, score: stats.score, accepted: true });
    const [day] = await api.db.select().from(gameDays);
    expect(day).toMatchObject({ plays: 1, wins: stats.outcome === 'win' ? 1 : 0 });
  });

  it('still counts after the maker made the game harder', async () => {
    const who = player();
    const { token, seed } = await session(who);
    const { stats, moves, rules } = play(seed);
    await api.db.update(games).set({ config: { ...config, difficulty: 'hard' }, revision: 2 });
    later(stats.durationMs);
    expect(await (await submit(who, { token, rules, moves })).json()).toMatchObject({
      score: stats.score,
      accepted: true,
    });
  });

  it('does not accept a game that was never played', async () => {
    const who = player();
    const cases: ((moves: readonly MergeMove[]) => {
      moves: readonly MergeMove[];
      wait: number;
    })[] = [
      // Someone let a program play, faster than time.
      (moves) => ({ moves, wait: 5_000 }),
      // Drops outside the box, and two in one step.
      () => ({ moves: [[1, 0]], wait: 300_000 }),
      () => ({
        moves: [
          [1, 180],
          [1, 180],
        ],
        wait: 300_000,
      }),
    ];
    for (const change of cases) {
      const { token, seed } = await session(who);
      const { moves, rules } = play(seed);
      const next = change(moves);
      later(next.wait);
      const answer = await submit(who, { token, rules, moves: next.moves });
      expect(await answer.json()).toMatchObject({ accepted: false });
      vi.useRealTimers();
    }
    expect(await api.db.select().from(gameDays)).toEqual([]);
  });

  it('refuses old rules and the results of another kind of game', async () => {
    const who = player();
    const { token, seed } = await session(who);
    const { moves, rules } = play(seed);
    later(300_000);
    const old = await submit(who, { token, rules: rules + 1, moves });
    expect([old.status, await errorOf(old)]).toEqual([409, 'conflict']);
    const stats = {
      outcome: 'win',
      durationMs: 40_000,
      bossDamagePermille: 1_000,
      stageReached: 3,
      hitsTaken: 0,
      dashes: 0,
    };
    expect((await submit(who, { token, stats })).status).toBe(400);
    vi.useRealTimers();
    const fight = await session(who, 'boss');
    expect((await submit(who, { token: fight.token, rules, moves })).status).toBe(400);
    expect(await api.db.select().from(plays)).toEqual([]);
  });

  it('shows the puzzle and not a boss in the preview of the link', async () => {
    const page = await (await player().request('/g/puzzle')).text();
    expect(page).toContain(`Can you make ${config.names[6]}?`);
    expect(page).toContain(`${config.productName} Merge`);
    expect(page).not.toMatch(/boss (fight|undefined)|undefined/);
    const card = await player().request('/api/games/puzzle/card.png');
    expect([card.status, card.headers.get('content-type')]).toEqual([200, 'image/png']);
  });
});
