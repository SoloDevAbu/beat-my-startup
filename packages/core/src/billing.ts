import type { PaymentEvent, PlanId, ProState } from '@bms/shared';
import { LIMITS } from './limits.ts';
import { PLANS } from './plans.ts';

const GRACE_MS = LIMITS.proGraceDays * 86_400_000;

/** Decides between events of the same moment, so that the order of arrival never does. */
const SAME_TIME: readonly PaymentEvent['type'][] = [
  'launch.paid',
  'launch.refunded',
  'pro.active',
  'pro.payment-failed',
  'pro.canceled',
  'pro.refunded',
];

export interface Entitlements {
  pro: { state: ProState; until: number } | null;
  /** True while a subscription can still charge the customer, also when Pro is off now. */
  renews: boolean;
  /** Ids of the games that have Launch. */
  launched: ReadonlySet<string>;
  /** Needed to open the page where a subscription is canceled. Kept after Pro ends. */
  customerId: string | null;
}

/**
 * What an account has paid for. `events` are all events of that account, in any order: services
 * repeat them and send them late, so only the time inside each event counts.
 */
export function readEntitlements(events: readonly PaymentEvent[], now: number): Entitlements {
  const sorted = events.toSorted(
    (a, b) => a.occurredAt - b.occurredAt || SAME_TIME.indexOf(a.type) - SAME_TIME.indexOf(b.type),
  );
  const refunded = new Set(
    sorted.filter((e) => e.type === 'launch.refunded').map((e) => e.reference),
  );
  const launched = new Set<string>();
  for (const event of sorted) {
    if (event.type === 'launch.paid' && !refunded.has(event.reference)) launched.add(event.gameId);
  }

  const references = new Set(sorted.map((event) => event.reference));
  const running = [...references]
    .map((reference) => sorted.filter((event) => event.reference === reference))
    .map((list) => readSubscription(list, now))
    .filter((pro) => pro !== null)
    .sort((a, b) => b.until - a.until);
  // A refund alone does not end a subscription, and neither does an unpaid renewal.
  const renews = [...references].some((reference) => {
    const last = sorted.findLast(
      (event) =>
        event.reference === reference &&
        event.type.startsWith('pro.') &&
        event.type !== 'pro.refunded',
    );
    return last !== undefined && last.type !== 'pro.canceled';
  });
  const customer = sorted.findLast((event) => event.type === 'pro.active');
  return { pro: running[0] ?? null, renews, launched, customerId: customer?.customerId ?? null };
}

function readSubscription(events: readonly PaymentEvent[], now: number): Entitlements['pro'] {
  let until = 0;
  let paidUntil = 0;
  let refundedUntil = 0;
  let state: ProState = 'active';
  for (const event of events) {
    if (event.type === 'pro.active') {
      until = event.paidUntil;
      paidUntil = Math.max(paidUntil, event.paidUntil);
      state = 'active';
    } else if (event.type === 'pro.payment-failed') {
      state = 'payment-failed';
    } else if (event.type === 'pro.canceled') {
      // Never later than what was paid for, whatever the service says.
      until = Math.min(until, event.endsAt);
      state = 'ending';
    } else if (event.type === 'pro.refunded') {
      // Only a payment for a later period turns Pro on again. Other news about it does not.
      refundedUntil = paidUntil;
    }
  }
  const end = state === 'ending' ? until : until + GRACE_MS;
  return until > refundedUntil && now < end ? { state, until } : null;
}

/** The plans that count for one game. */
export function plansOfGame({ pro, launched }: Entitlements, gameId: string): PlanId[] {
  return [
    'free',
    ...(launched.has(gameId) ? ['launch' as const] : []),
    ...(pro ? ['pro' as const] : []),
  ];
}

/** Published games per account. */
export const maxPublished = ({ pro }: Entitlements) => PLANS[pro ? 'pro' : 'free'].maxGames;
