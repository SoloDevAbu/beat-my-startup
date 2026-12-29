import { aiCalls, createDb, type Db } from '@bms/db';
import { createTestD1 } from '@bms/db/testing';
import { afterAll, beforeAll, beforeEach, expect, it } from 'vitest';
import { createAiLedger } from './ai-ledger.ts';

let db: Db;
let dispose: () => Promise<void>;
const call = { siteKey: 'a.example', attempt: 1, model: 'm', maxCostMicros: 100 } as const;

beforeAll(async () => {
  const test = await createTestD1();
  db = createDb(test.d1);
  dispose = test.dispose;
});
beforeEach(() => db.delete(aiCalls));
afterAll(() => dispose());

it('does not let calls at the same moment pass the limit together', async () => {
  const ledger = createAiLedger(db, { month: 350 });
  const ids = await Promise.all(Array.from({ length: 10 }, () => ledger.reserve(call)));
  expect(ids.filter((id) => id !== null)).toHaveLength(3);
});

it('replaces the reserved amount with the real cost', async () => {
  const ledger = createAiLedger(db, { month: 100 });
  const id = await ledger.reserve(call);
  expect(await ledger.reserve(call)).toBeNull();
  const usage = { inputTokens: 5, outputTokens: 6, costMicros: 0, durationMs: 7 };
  await ledger.settle(id ?? '', { attempt: 1, model: 'm', result: 'ok', ...usage });
  expect(await db.select().from(aiCalls)).toEqual([
    expect.objectContaining({ id, siteKey: 'a.example', result: 'ok', ...usage }),
  ]);
  expect(await ledger.reserve(call)).not.toBeNull();
});

it('counts a call that never came back at its full price', async () => {
  await createAiLedger(db, { month: 100 }).reserve(call);
  expect(await db.select().from(aiCalls)).toEqual([
    expect.objectContaining({ result: 'error', costMicros: 100 }),
  ]);
});

it('starts again every month', async () => {
  const ledger = createAiLedger(db, { month: 100 });
  await ledger.reserve(call);
  const now = new Date();
  const lastMonth = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth()) - 1);
  await db.update(aiCalls).set({ createdAt: lastMonth });
  expect(await ledger.reserve(call)).not.toBeNull();
});

it('also limits one day', async () => {
  const ledger = createAiLedger(db, { day: 100 });
  await ledger.reserve(call);
  expect(await ledger.reserve(call)).toBeNull();
  await db.update(aiCalls).set({ createdAt: new Date(Date.now() - 86_400_000) });
  expect(await ledger.reserve(call)).not.toBeNull();
});
