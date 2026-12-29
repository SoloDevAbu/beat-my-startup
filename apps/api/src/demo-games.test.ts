import { games, rateLimits } from '@bms/db';
import { MERGE_RULES_VERSION } from '@bms/game/merge-rules';
import { gameConfigSchema, playSessionSchema } from '@bms/shared';
import { DEMO_BOSSES } from '@bms/shared/demo';
import { isDemoMerge } from '@bms/shared/demo-merges';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { allDemoGames, demoGamesSql } from './demo-games.ts';
import { readPlayToken } from './play-token.ts';
import { createTestApi } from './testing.ts';

let api: Awaited<ReturnType<typeof createTestApi>>;
beforeAll(async () => {
  api = await createTestApi();
});
afterAll(() => api.dispose());

const demos = await allDemoGames();
const seed = (games = demos) => api.env.DB.prepare(demoGamesSql(Date.now(), games)).run();
const find = async (slug: string) =>
  (await api.db.select().from(games).where(eq(games.slug, slug)))[0];

it('adds every demo as a game that anyone can open', async () => {
  await seed();
  for (const { slug, config } of demos) {
    const response = await api.browser().request(`/api/games/${slug}`);
    expect(response.status, slug).toBe(200);
    expect(gameConfigSchema.parse(config)).toEqual(config);
    expect(await response.json()).toMatchObject({ slug, config, official: true });
  }
});

it('saves the result of every demo, whatever its id', async () => {
  const visitor = api.browser();
  for (const { slug, id, config } of demos) {
    expect(isDemoMerge(id)).toBe('kind' in config);
    const start = await visitor.request(`/api/games/${slug}/sessions`, { json: { revision: 1 } });
    const { token } = playSessionSchema.parse(await start.json());
    const claims = await readPlayToken(api.env, token);
    expect(claims?.gameId, slug).toBe(id);
    // The limit is per minute, and this visitor is quick.
    await api.db.delete(rateLimits);
  }
  const start = await visitor.request('/api/games/demo-merge-music/sessions', {
    json: { revision: 1 },
  });
  const { token } = playSessionSchema.parse(await start.json());
  const json = { token, rules: MERGE_RULES_VERSION, moves: [] };
  expect((await visitor.request('/api/plays', { json })).status).toBe(200);
  expect(new Set(demos.map(({ id }) => id)).size).toBe(demos.length);
});

it('changes only what is new when it runs again', async () => {
  await api.db.update(games).set({ status: 'hidden' }).where(eq(games.slug, 'verb-kraken'));
  const [first, ...rest] = DEMO_BOSSES;
  if (!first) throw new Error('missing');
  const edited = { ...first, config: { ...first.config, introLine: "It's late." } };
  await seed([...rest, edited]);
  expect(await find(first.slug)).toMatchObject({
    revision: 2,
    config: { introLine: "It's late." },
  });
  expect(await find('spam-phantom')).toMatchObject({ revision: 1, status: 'published' });
  expect(await find('verb-kraken')).toMatchObject({ revision: 1, status: 'hidden' });
});
