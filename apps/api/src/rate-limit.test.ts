import { createDb, rateLimits } from '@bms/db';
import { createTestD1 } from '@bms/db/testing';
import { afterEach, expect, it, vi } from 'vitest';
import { useLimit } from './rate-limit.ts';

afterEach(() => vi.useRealTimers());

it('allows exactly the maximum, also at the same moment, and starts again later', async () => {
  const { d1, dispose } = await createTestD1();
  try {
    vi.useFakeTimers({ toFake: ['Date'], now: 1_000_000 });
    const db = createDb(d1);
    const limit = { max: 3, windowSeconds: 60 };
    const tries = await Promise.all(Array.from({ length: 5 }, () => useLimit(db, 'a', limit)));
    expect(tries.filter((t) => t.allowed)).toHaveLength(3);
    expect(tries.find((t) => !t.allowed)?.retryAfter).toBe(60);
    expect((await useLimit(db, 'b', limit)).allowed).toBe(true);

    vi.setSystemTime(1_000_000 + 59_999);
    expect(await useLimit(db, 'a', limit)).toEqual({ allowed: false, retryAfter: 1 });
    vi.setSystemTime(1_000_000 + 60_000);
    expect((await useLimit(db, 'a', limit)).allowed).toBe(true);
    // The row for "b" ended too, so it was cleaned up.
    expect(await db.select().from(rateLimits)).toHaveLength(1);
  } finally {
    await dispose();
  }
});
