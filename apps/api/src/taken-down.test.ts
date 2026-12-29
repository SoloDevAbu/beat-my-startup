import { games } from '@bms/db';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { isPageBlocked } from './taken-down.ts';
import { createTestApi } from './testing.ts';

let api: Awaited<ReturnType<typeof createTestApi>>;
beforeAll(async () => {
  api = await createTestApi();
  await api.makeDraft(api.browser(), 'taken');
});
afterAll(() => api.dispose());

it.each([
  ['shop.example', 'shop.example', true],
  ['shop.example', 'shop.example?a=1', true],
  ['shop.example?a=1', 'shop.example', true],
  ['shop.example?a=1', 'Shop.example?a=2', true],
  ['shop.example?a=1', 'shop.example/other', false],
  ['shop.example/tool', 'shop.example/tool?a=1', true],
  ['video.example/watch?v=1', 'video.example/watch?v=1&t=5', false],
  ['video.example/watch?v=1', 'video.example/watch?v=2', false],
])('after %s was hidden, blocks %s: %s', async (hidden, siteKey, blocked) => {
  await api.db
    .update(games)
    .set({ status: 'hidden', siteKey: hidden })
    .where(eq(games.slug, 'taken'));
  expect(await isPageBlocked(api.db, { siteKey, official: false })).toBe(blocked);
  expect(await isPageBlocked(api.db, { siteKey, official: true })).toBe(false);
});
