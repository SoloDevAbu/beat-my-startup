import { z } from 'zod';

export const PLAN_IDS = ['free', 'launch', 'pro', 'sponsor'] as const;
export const planIdSchema = z.enum(PLAN_IDS);
export type PlanId = z.infer<typeof planIdSchema>;

export const FEATURES = [
  'no-branding',
  'prize-code',
  'email-list',
  'csv-export',
  'embed',
  'full-stats',
  'featured',
] as const;
export type Feature = (typeof FEATURES)[number];

export interface Plan {
  id: PlanId;
  name: string;
  /** US cents. Null means the price is agreed by hand. */
  priceCents: number | null;
  billing: 'free' | 'once-per-game' | 'monthly' | 'manual';
  features: readonly Feature[];
  /** Saved games per account. Launch and Sponsor apply to one game, so they add none. */
  maxGames: number | null;
}
