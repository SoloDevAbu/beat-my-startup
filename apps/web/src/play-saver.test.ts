import type { PlayStats } from '@bms/shared';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { ApiRequestError, createSession, submitPlay } from './api.ts';
import { PlaySaver } from './play-saver.ts';

vi.mock('./api.ts', () => {
  class ApiRequestError extends Error {
    readonly code: string;
    constructor(code: string, message: string) {
      super(message);
      this.code = code;
    }
  }
  return { ApiRequestError, createSession: vi.fn(), submitPlay: vi.fn() };
});

const stats: PlayStats = {
  outcome: 'lose',
  durationMs: 9_000,
  bossDamagePermille: 100,
  stageReached: 1,
  hitsTaken: 3,
  dashes: 0,
};
const receipt = {
  playId: 'play',
  shareId: 'share',
  outcome: 'lose',
  score: 400,
  accepted: true,
} as const;
const create = vi.mocked(createSession);
const submit = vi.mocked(submitPlay);
let saver: PlaySaver;

beforeEach(() => {
  vi.useFakeTimers();
  let count = 0;
  create.mockReset().mockImplementation(async () => {
    count += 1;
    return { token: `token-${count}`, seed: count };
  });
  submit.mockReset().mockResolvedValue(receipt);
  saver = new PlaySaver({ slug: 'boss', revision: 1 });
});
afterEach(() => vi.useRealTimers());

it('gives every fight its own session, ready before a restart', async () => {
  await saver.prepare();
  expect(saver.begin()).toBe(1);
  await vi.runAllTimersAsync();
  expect(await saver.finish({ stats })).toEqual(receipt);
  expect(saver.begin()).toBe(2);
  await saver.finish({ stats });
  expect(submit.mock.calls.map(([play]) => play.token)).toEqual(['token-1', 'token-2']);
});

it('sends the same result again after a lost answer', async () => {
  await saver.prepare();
  saver.begin();
  submit.mockRejectedValueOnce(new TypeError('Failed to fetch'));
  submit.mockRejectedValueOnce(new ApiRequestError('internal', 'Something went wrong.'));
  const saved = saver.finish({ stats });
  await vi.runAllTimersAsync();
  expect(await saved).toEqual(receipt);
  expect(new Set(submit.mock.calls.map(([play]) => play.token))).toEqual(new Set(['token-1']));
});

it('does not repeat a result that the server refused', async () => {
  await saver.prepare();
  saver.begin();
  submit.mockRejectedValue(new ApiRequestError('invalid-request', 'No.'));
  expect(await saver.finish({ stats })).toBeNull();
  expect(submit).toHaveBeenCalledTimes(1);
});

it('plays without a session, and gets one for the fight after it', async () => {
  create.mockRejectedValueOnce(new TypeError('Failed to fetch'));
  await saver.prepare();
  create.mockRejectedValueOnce(new TypeError('Failed to fetch'));
  expect(saver.begin()).toBeGreaterThanOrEqual(0);
  await vi.runAllTimersAsync();
  expect(await saver.finish({ stats })).toBeNull();
  expect(submit).not.toHaveBeenCalled();
  await vi.runAllTimersAsync();
  saver.begin();
  expect(await saver.finish({ stats })).toEqual(receipt);
});

it('never uses a session that could run out during the fight', async () => {
  await saver.prepare();
  vi.advanceTimersByTime(51 * 60_000);
  saver.refresh();
  await vi.runAllTimersAsync();
  expect(saver.begin()).toBe(2);
});

it('notices that the maker changed the boss', async () => {
  create.mockRejectedValue(new ApiRequestError('conflict', 'Changed.'));
  await saver.prepare();
  expect(saver.outdated).toBe(true);
});

it('asks for a new page when the rules on the server are newer', async () => {
  await saver.prepare();
  saver.begin();
  submit.mockRejectedValue(new ApiRequestError('conflict', 'Reload.'));
  expect(await saver.finish({ rules: 1, moves: [] })).toBeNull();
  expect(saver.outdated).toBe(true);
});
