import { PLANS } from '@bms/core';

/** "$19". Cents are shown only when there are any. */
export function price(plan: 'free' | 'launch' | 'pro'): string {
  const dollars = PLANS[plan].priceCents / 100;
  return `$${Number.isInteger(dollars) ? dollars : dollars.toFixed(2)}`;
}
