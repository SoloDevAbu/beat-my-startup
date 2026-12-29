import { games } from '@bms/db';
import { gameConfigSchema } from '@bms/shared';
import { DEMO_BOSSES } from '@bms/shared/demo';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { allDemoGames, demoGamesSql } from './demo-games.ts';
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
