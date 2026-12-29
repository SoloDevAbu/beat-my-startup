import { createDb, rateLimits } from '@bms/db';
import { createTestD1 } from '@bms/db/testing';
import { Hono } from 'hono';
import { afterEach, expect, it, vi } from 'vitest';
import { useLimit, visitorNetwork } from './rate-limit.ts';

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

it.each([
  ['192.0.2.7', '192.0.2.7'],
  ['2001:db8:1:2:3:4:5:6', '2001:db8:1:2'],
  ['2001:db8::1', '2001:db8:0:0'],
  ['2001:db8:1::', '2001:db8:1:0'],
  ['::1', '0:0:0:0'],
])('puts %s in the network %s', async (ip, network) => {
  const app = new Hono().get('/', (c) => c.text(visitorNetwork(c)));
  const response = await app.request('/', { headers: { 'cf-connecting-ip': ip } });
  expect(await response.text()).toBe(network);
});
