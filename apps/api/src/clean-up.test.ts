import { games, rateLimits, sessions, users, verifications } from '@bms/db';
import { sampleBoss } from '@bms/shared/testing';
import { expect, it } from 'vitest';
import { cleanUp } from './clean-up.ts';
import { createTestApi } from './testing.ts';

const DAY = 86_400_000;

it('deletes old drafts and sign-ins every night, and nothing else', async () => {
  const api = await createTestApi();
  const now = new Date();
  const ago = (days: number) => new Date(now.getTime() - days * DAY);
  const times = { createdAt: ago(60), updatedAt: ago(60) };
  await api.db
    .insert(users)
    .values({ id: 'maker', name: 'Maker', email: 'maker@example.com', ...times });

  const game = (id: string, changes: Partial<typeof games.$inferInsert> = {}) =>
    api.db.insert(games).values({
      id,
      slug: id,
      siteUrl: 'https://example.com',
      siteKey: id,
      config: sampleBoss,
      ...times,
      ...changes,
    });
  await game('old-draft');
  await game('edited-draft', { updatedAt: ago(29) });
  await game('draft-with-owner', { ownerId: 'maker' });
  await game('demo-boss', { status: 'published' });
  await game('hidden-boss', { status: 'hidden' });

  for (const [id, expiresAt] of [
    ['expired', ago(1)],
    ['valid', ago(-1)],
  ] as const) {
    await api.db.insert(sessions).values({ id, token: id, userId: 'maker', expiresAt, ...times });
    await api.db.insert(rateLimits).values({ key: id, count: 1, expiresAt });
    await api.db
      .insert(verifications)
      .values({ id, identifier: 'maker@example.com', value: id, expiresAt, ...times });
  }

  await cleanUp(api.db);

  const ids = (rows: { id: string }[]) => rows.map((row) => row.id).sort();
  expect(ids(await api.db.select().from(games))).toEqual([
    'demo-boss',
    'draft-with-owner',
    'edited-draft',
    'hidden-boss',
  ]);
  expect(ids(await api.db.select().from(sessions))).toEqual(['valid']);
  expect(ids(await api.db.select().from(verifications))).toEqual(['valid']);
  const counters = await api.db.select({ id: rateLimits.key }).from(rateLimits);
  expect(ids(counters)).toEqual(['valid']);
  await api.dispose();
});
