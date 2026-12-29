import {
  type CheckoutRequest,
  InvalidWebhookError,
  type PaymentEvent,
  type PaymentProvider,
} from '@bms/shared';
import { z } from 'zod';

export interface DodoSettings {
  apiKey: string;
  /** Starts with `whsec_`. */
  webhookSecret: string;
  /** Test mode takes no real money. */
  mode: 'test' | 'live';
  launchProductId: string;
  proProductId: string;
}

const API = { test: 'https://test.dodopayments.com', live: 'https://live.dodopayments.com' };
const TIMEOUT_MS = 10_000;
const MAX_AGE_SECONDS = 5 * 60;

/** We add this to every checkout, and Dodo sends it back with each payment and subscription. */
const metadataSchema = z.object({ account_id: z.string().min(1), game_id: z.string().optional() });
const time = z.iso.datetime({ offset: true }).transform((text) => Date.parse(text));

const paymentSchema = z.object({
  payment_id: z.string(),
  subscription_id: z.string().nullish(),
  metadata: z.unknown(),
  refund_status: z.string().nullish(),
  service_periods: z.array(z.object({ subscription_id: z.string(), ends_at: time })).nullish(),
  product_cart: z.array(z.object({ product_id: z.string() })).nullish(),
});
const subscriptionSchema = z.object({
  subscription_id: z.string(),
  product_id: z.string(),
  status: z.string(),
  next_billing_date: time,
  cancel_at_next_billing_date: z.boolean(),
  customer: z.object({ customer_id: z.string() }),
  metadata: z.unknown(),
});
const webhookSchema = z.object({ type: z.string(), timestamp: time, data: z.unknown() });

/** Written against the official `dodopayments` 2.68 types. Not yet tried with real keys. */
export class DodoPaymentProvider implements PaymentProvider {
  readonly #settings: DodoSettings;
  readonly #fetch: typeof fetch;

  constructor(settings: DodoSettings, fetcher: typeof fetch = (...args) => fetch(...args)) {
    this.#settings = settings;
    this.#fetch = fetcher;
  }

  async createCheckout({ purchase, accountId, email, successUrl, cancelUrl }: CheckoutRequest) {
    const { launchProductId, proProductId } = this.#settings;
    const isLaunch = purchase.plan === 'launch';
    const answer = await this.#call('POST', '/checkouts', {
      product_cart: [{ product_id: isLaunch ? launchProductId : proProductId, quantity: 1 }],
      customer: { email },
      metadata: { account_id: accountId, ...(isLaunch && { game_id: purchase.gameId }) },
      return_url: successUrl,
      cancel_url: cancelUrl,
    });
    return { url: z.object({ checkout_url: z.url() }).parse(answer).checkout_url };
  }

  async createPortal(customerId: string, returnUrl: string) {
    const query = new URLSearchParams({ return_url: returnUrl });
    const path = `/customers/${encodeURIComponent(customerId)}/customer-portal/session?${query}`;
    return { url: z.object({ link: z.url() }).parse(await this.#call('POST', path)).link };
  }

  async readWebhook(rawBody: string, headers: Headers): Promise<PaymentEvent | null> {
    const id = await this.#checkSignature(rawBody, headers);
    const { type, timestamp, data } = webhookSchema.parse(JSON.parse(rawBody));
    const base = { id, occurredAt: timestamp };

    if (type === 'payment.succeeded') {
      const payment = this.#readPayment(paymentSchema.parse(data));
      return payment?.gameId
        ? {
            ...base,
            type: 'launch.paid',
            accountId: payment.accountId,
            reference: payment.reference,
            gameId: payment.gameId,
          }
        : null;
    }
    if (type.startsWith('subscription.')) return this.#readSubscription(base, data);
    // A dispute that we did not answer in time counts as accepted.
    const isLost = ['dispute.lost', 'dispute.accepted', 'dispute.expired'].includes(type);
    if (type === 'refund.succeeded' || isLost) return this.#readRefund(base, data);
    return null;
  }

  /** Null for a payment that has nothing to do with this app. */
  #readPayment(payment: z.infer<typeof paymentSchema>) {
    const metadata = metadataSchema.safeParse(payment.metadata);
    if (!metadata.success) return null;
    const { account_id: accountId, game_id: gameId } = metadata.data;
    if (payment.subscription_id) return { accountId, reference: payment.subscription_id };
    // Payment links can carry any metadata, so only the right product counts.
    const isLaunch = payment.product_cart?.some(
      (item) => item.product_id === this.#settings.launchProductId,
    );
    return isLaunch && gameId ? { accountId, reference: payment.payment_id, gameId } : null;
  }

  #readSubscription(base: { id: string; occurredAt: number }, data: unknown): PaymentEvent | null {
    const subscription = subscriptionSchema.parse(data);
    const metadata = metadataSchema.safeParse(subscription.metadata);
    if (!metadata.success || subscription.product_id !== this.#settings.proProductId) return null;
    const event = {
      ...base,
      accountId: metadata.data.account_id,
      reference: subscription.subscription_id,
    };
    const until = subscription.next_billing_date;
    // The status says more than the name of the event: `subscription.updated` has them all.
    switch (subscription.status) {
      case 'active':
        return subscription.cancel_at_next_billing_date
          ? { ...event, type: 'pro.canceled', endsAt: until }
          : {
              ...event,
              type: 'pro.active',
              customerId: subscription.customer.customer_id,
              paidUntil: until,
            };
      case 'past_due':
      case 'on_hold':
        return { ...event, type: 'pro.payment-failed' };
      case 'cancelled':
      case 'expired':
        return { ...event, type: 'pro.canceled', endsAt: until };
      default:
        return null;
    }
  }

  /** Refunds and disputes name only the payment, so ask what it was for. */
  async #readRefund(
    base: { id: string; occurredAt: number },
    data: unknown,
  ): Promise<PaymentEvent | null> {
    const refund = z
      .object({ payment_id: z.string(), is_partial: z.boolean().optional() })
      .parse(data);
    const path = `/payments/${encodeURIComponent(refund.payment_id)}`;
    const full = paymentSchema.parse(await this.#call('GET', path));
    // A partial refund is a favour, so the maker keeps what they bought. Several can add up to all.
    if (refund.is_partial && full.refund_status !== 'full') return null;
    // Money back for a month that is over does not take away the month that was paid after it.
    const periods = full.service_periods ?? [];
    if (periods.length > 0 && periods.every((period) => period.ends_at <= base.occurredAt)) {
      return null;
    }
    const payment = this.#readPayment(full);
    if (!payment) return null;
    const { accountId, reference, gameId } = payment;
    return gameId
      ? { ...base, type: 'launch.refunded', accountId, reference, gameId }
      : { ...base, type: 'pro.refunded', accountId, reference };
  }

  async #call(method: 'GET' | 'POST', path: string, body?: unknown): Promise<unknown> {
    const response = await this.#fetch(API[this.#settings.mode] + path, {
      method,
      headers: {
        authorization: `Bearer ${this.#settings.apiKey}`,
        ...(body !== undefined && { 'content-type': 'application/json' }),
      },
      body: body === undefined ? null : JSON.stringify(body),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!response.ok) {
      const [endpoint] = path.split('?');
      throw new Error(`Dodo answered ${method} ${endpoint} with ${response.status}`);
    }
    return response.json();
  }

  /** Follows https://www.standardwebhooks.com, which Dodo uses. Returns the id of the event. */
  async #checkSignature(rawBody: string, headers: Headers): Promise<string> {
    const id = headers.get('webhook-id');
    const sentAt = headers.get('webhook-timestamp');
    if (!id || !sentAt) throw new InvalidWebhookError('Missing headers');
    if (!(Math.abs(Date.now() / 1_000 - Number(sentAt)) <= MAX_AGE_SECONDS)) {
      throw new InvalidWebhookError('Webhook is too old');
    }
    const key = await crypto.subtle.importKey(
      'raw',
      fromBase64(this.#settings.webhookSecret.replace(/^whsec_/, '')),
      { name: 'HMAC', hash: 'SHA-256' },
      false,
      ['verify'],
    );
    const signed = new TextEncoder().encode(`${id}.${sentAt}.${rawBody}`);
    // There are several signatures while a secret is being replaced. 32 bytes are 44 characters.
    for (const entry of (headers.get('webhook-signature') ?? '').split(' ')) {
      const [version, signature = ''] = entry.split(',');
      if (version !== 'v1' || !/^[A-Za-z0-9+/]{43}=$/.test(signature)) continue;
      if (await crypto.subtle.verify('HMAC', key, fromBase64(signature), signed)) return id;
    }
    throw new InvalidWebhookError('Wrong signature');
  }
}

const fromBase64 = (text: string) => Uint8Array.from(atob(text), (char) => char.charCodeAt(0));
