import { DrizzleQueryError } from 'drizzle-orm';
import { afterEach, expect, it, vi } from 'vitest';
import { logError } from './log.ts';

afterEach(() => vi.restoreAllMocks());

it('logs a failed query without its values', () => {
  const log = vi.spyOn(console, 'error').mockImplementation(() => {});
  const cause = new Error('no such table: winners');
  logError(new DrizzleQueryError('insert into winners', ['ada@example.com', 'CODE-1'], cause));
  expect(log).toHaveBeenCalledWith('Failed query: insert into winners', cause);
});

it('logs every other error whole', () => {
  const log = vi.spyOn(console, 'error').mockImplementation(() => {});
  const error = new Error('Test');
  logError(error);
  expect(log).toHaveBeenCalledWith(error);
});
