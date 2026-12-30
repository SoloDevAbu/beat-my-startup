import { sampleBoss } from '@bms/shared/testing';
import { eq, sql } from 'drizzle-orm';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { createDb, type Db, games } from './index.ts';
import { createTestD1 } from './testing.ts';

let db: Db;
let dispose: () => Promise<void>;

beforeAll(async () => {
  const test = await createTestD1();
  db = createDb(test.d1);
  dispose = test.dispose;
});
afterAll(() => dispose());

const game = (id: string, slug: string) => ({
  id,
  slug,
  siteUrl: 'https://example.com/',
  siteKey: 'example.com',
  config: sampleBoss,
  createdAt: new Date(1_000),
  updatedAt: new Date(1_000),
});

it('saves a game with safe defaults and reads the boss back unchanged', async () => {
  await db.insert(games).values(game('1', 'taskly'));
  const [saved] = await db.select().from(games).where(eq(games.slug, 'taskly'));
  expect(saved).toMatchObject({ revision: 1, status: 'draft', official: false });
  expect(saved?.config).toEqual(sampleBoss);
  expect(saved?.createdAt).toEqual(new Date(1_000));
});

it('does not allow two games with the same slug', async () => {
  await db.insert(games).values(game('2', 'same'));
  await expect(db.insert(games).values(game('3', 'same'))).rejects.toThrow();
});

it("counts a maker's published games without reading those of others", async () => {
  const query = sql`EXPLAIN QUERY PLAN SELECT id FROM ${games} WHERE owner_id = 'a' AND status = 'published'`;
  const [plan] = await db.all<{ detail: string }>(query);
  expect(plan?.detail).toContain('games_owner (owner_id=? AND status=?)');
});
