import { z } from 'zod';
import { slugSchema } from './api.ts';

/** POST /api/my/billing/checkout request. The server sets the price, so none is sent. */
export const checkoutSchema = z.discriminatedUnion('plan', [
  z.strictObject({ plan: z.literal('launch'), slug: slugSchema }),
  z.strictObject({ plan: z.literal('pro') }),
]);
export type Checkout = z.infer<typeof checkoutSchema>;

/** The page of the payment service to open next. Also the answer of POST /api/my/billing/portal. */
export const paymentPageSchema = z.object({ url: z.url({ protocol: /^https?$/ }) });

/** `ending` was canceled and still runs. `payment-failed` still runs too, but needs a new card. */
export const proStateSchema = z.enum(['active', 'ending', 'payment-failed']);
export type ProState = z.infer<typeof proStateSchema>;

/** GET /api/my/billing response. Only payments that the payment service confirmed count. */
export const billingSchema = z.object({
  /** `until` is Unix milliseconds: the next payment, or the end when it is not renewed. */
  pro: z.object({ state: proStateSchema, until: z.int() }).nullable(),
  /** Games that have Launch. */
  launched: z.array(slugSchema),
  /** False when there is no subscription to cancel or change. */
  canManage: z.boolean(),
});
export type Billing = z.infer<typeof billingSchema>;
