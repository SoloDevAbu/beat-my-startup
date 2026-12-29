import type { Feature, Plan, PlanId } from '@bms/shared';

const LAUNCH_FEATURES = [
  'no-branding',
  'prize-code',
  'email-list',
  'csv-export',
] as const satisfies readonly Feature[];

/** The only place where prices and plan contents are set. */
export const PLANS = {
  free: { id: 'free', name: 'Free', priceCents: 0, billing: 'free', features: [], maxGames: 3 },
  launch: {
    id: 'launch',
    name: 'Launch',
    priceCents: 1_900,
    billing: 'once-per-game',
    features: LAUNCH_FEATURES,
    maxGames: null,
  },
  pro: {
    id: 'pro',
    name: 'Pro',
    priceCents: 1_900,
    billing: 'monthly',
    features: [...LAUNCH_FEATURES, 'embed', 'full-stats'],
    maxGames: 25,
  },
  sponsor: {
    id: 'sponsor',
    name: 'Sponsor',
    priceCents: null,
    billing: 'manual',
    features: ['featured'],
    maxGames: null,
  },
} as const satisfies { [Id in PlanId]: Plan & { id: Id } };

/** Features of one game: the account's plan plus whatever was bought for that game. */
export function gameFeatures(plans: readonly PlanId[]): ReadonlySet<Feature> {
  return new Set(plans.flatMap((id): readonly Feature[] => PLANS[id].features));
}
