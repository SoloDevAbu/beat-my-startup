import type { PaymentEvent } from '@bms/shared';
import { describe, expect, it } from 'vitest';
import { maxPublished, plansOfGame, readEntitlements } from './index.ts';

const DAY = 86_400_000;
const base = (occurredAt: number, reference: string) => ({
  id: crypto.randomUUID(),
  accountId: 'ada',
  occurredAt,
  reference,
});
const active = (at: number, paidUntil: number, reference = 'sub'): PaymentEvent => ({
  ...base(at, reference),
  type: 'pro.active',
  customerId: 'cus',
  paidUntil,
});
const failed = (at: number): PaymentEvent => ({ ...base(at, 'sub'), type: 'pro.payment-failed' });
const refunded = (at: number): PaymentEvent => ({ ...base(at, 'sub'), type: 'pro.refunded' });
const canceled = (at: number, endsAt: number): PaymentEvent => ({
  ...base(at, 'sub'),
  type: 'pro.canceled',
  endsAt,
});
const launch = (type: 'launch.paid' | 'launch.refunded', reference: string): PaymentEvent => ({
  ...base(type === 'launch.paid' ? 1 : 2, reference),
  type,
  gameId: 'game',
});

/** Checks the same events in both orders, because the order of arrival must not matter. */
const pro = (events: PaymentEvent[], now: number) => {
  const result = readEntitlements(events, now).pro;
  expect(readEntitlements(events.toReversed(), now).pro).toEqual(result);
  return result;
};

describe('Pro', () => {
  it('is off without payments', () => {
    const nothing = readEntitlements([], 0);
    expect(plansOfGame(nothing, 'game')).toEqual(['free']);
    expect(maxPublished(nothing)).toBe(3);
  });

  it('may charge again until every subscription is canceled', () => {
    const renews = (...events: PaymentEvent[]) => readEntitlements(events, 100 * DAY).renews;
    expect(renews()).toBe(false);
    expect(renews(launch('launch.paid', 'pay'))).toBe(false);
    // Long unpaid, and refunded: Pro is off, but the subscription still exists.
    expect(renews(active(0, 30 * DAY))).toBe(true);
    expect(renews(active(0, 30 * DAY), failed(30 * DAY))).toBe(true);
    expect(renews(active(0, 120 * DAY), refunded(1))).toBe(true);
    expect(renews(active(0, 120 * DAY), canceled(1, 120 * DAY))).toBe(false);
    const second = active(2, 110 * DAY, 'other');
    expect(renews(active(0, 120 * DAY), canceled(1, 120 * DAY), second)).toBe(true);
  });

  it('runs until the paid date plus the extra days, and a renewal extends it', () => {
    const first = active(0, 30 * DAY);
    expect(pro([first], 32 * DAY)).toEqual({ state: 'active', until: 30 * DAY });
    expect(pro([first], 33 * DAY)).toBeNull();
    expect(pro([first, active(30 * DAY, 60 * DAY)], 40 * DAY)?.until).toBe(60 * DAY);
    expect(maxPublished(readEntitlements([first], DAY))).toBe(25);
  });

  it('keeps the extra days after a failed payment, and recovers when it is paid', () => {
    const events = [active(0, 30 * DAY), failed(30 * DAY)];
    expect(pro(events, 31 * DAY)?.state).toBe('payment-failed');
    expect(pro(events, 33 * DAY)).toBeNull();
    expect(pro([...events, active(34 * DAY, 60 * DAY)], 35 * DAY)?.state).toBe('active');
  });

  it('ends exactly on the last day when canceled, unless the maker changes their mind', () => {
    const events = [active(0, 30 * DAY), canceled(5 * DAY, 30 * DAY)];
    expect(pro(events, 30 * DAY - 1)?.state).toBe('ending');
    expect(pro(events, 30 * DAY)).toBeNull();
    expect(pro([...events, active(6 * DAY, 30 * DAY)], 7 * DAY)?.state).toBe('active');
  });

  it('ends at once when refunded, and only a new payment brings it back', () => {
    const events = [active(0, 30 * DAY), refunded(5 * DAY)];
    expect(pro(events, 5 * DAY)).toBeNull();
    expect(pro([...events, canceled(6 * DAY, 30 * DAY)], 7 * DAY)).toBeNull();
    expect(pro([...events, active(6 * DAY, 30 * DAY)], 7 * DAY)).toBeNull();
    expect(pro([...events, active(30 * DAY, 60 * DAY)], 31 * DAY)).not.toBeNull();
  });

  it('never runs longer than what was paid for, whatever a cancellation says', () => {
    const unpaid = [active(0, 30 * DAY), failed(30 * DAY), canceled(31 * DAY, 60 * DAY)];
    expect(pro(unpaid, 45 * DAY)).toBeNull();
    const back = [active(0, 30 * DAY), refunded(5 * DAY), canceled(6 * DAY, 30 * DAY + 1)];
    expect(pro(back, 7 * DAY)).toBeNull();
  });

  it('blocks the refunded period also when it was canceled at once before', () => {
    const events = [active(0, 30 * DAY), canceled(5 * DAY, 5 * DAY), refunded(6 * DAY)];
    expect(pro([...events, active(7 * DAY, 30 * DAY)], 8 * DAY)).toBeNull();
  });

  it('does not depend on the order of events from the same moment', () => {
    expect(pro([active(0, 30 * DAY), refunded(0)], DAY)).toBeNull();
    expect(pro([active(0, 30 * DAY), canceled(0, 30 * DAY)], DAY)?.state).toBe('ending');
  });

  it('is not turned on by a cancellation alone', () => {
    expect(pro([canceled(0, 30 * DAY)], DAY)).toBeNull();
  });

  it('counts a second subscription when the first one ended', () => {
    const events = [active(0, 30 * DAY), refunded(1), active(2, 31 * DAY, 'new')];
    expect(pro(events, DAY)?.until).toBe(31 * DAY);
  });
});

it('gives Launch to the paid game only, and takes it back on a refund in any order', () => {
  const paid = launch('launch.paid', 'pay_1');
  const refund = launch('launch.refunded', 'pay_1');
  expect(plansOfGame(readEntitlements([paid], 0), 'game')).toEqual(['free', 'launch']);
  expect(plansOfGame(readEntitlements([paid], 0), 'other')).toEqual(['free']);
  expect(readEntitlements([paid, refund], 0).launched.size).toBe(0);
  expect(readEntitlements([refund, paid], 0).launched.size).toBe(0);
  const again = launch('launch.paid', 'pay_2');
  expect(readEntitlements([paid, refund, again], 0).launched.has('game')).toBe(true);
});
