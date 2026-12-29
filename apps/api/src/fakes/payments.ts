import {
  type CheckoutRequest,
  InvalidWebhookError,
  type PaymentEvent,
  type PaymentProvider,
} from '@bms/shared';

const SECRET = 'fake-webhook-secret-for-local-use';
const MAX_AGE_MS = 5 * 60_000;

const encode = (text: string) => new TextEncoder().encode(text);

const importKey = () =>
  crypto.subtle.importKey('raw', encode(SECRET), { name: 'HMAC', hash: 'SHA-256' }, false, [
    'sign',
    'verify',
  ]);

const toHex = (bytes: ArrayBuffer) =>
  [...new Uint8Array(bytes)].map((byte) => byte.toString(16).padStart(2, '0')).join('');

const fromHex = (hex: string) =>
  new Uint8Array((hex.match(/../g) ?? []).map((pair) => Number.parseInt(pair, 16)));

/** Takes no money, but signs and checks webhooks the way a real service does. */
export class FakePaymentProvider implements PaymentProvider {
  readonly checkouts: CheckoutRequest[] = [];

  async createCheckout(request: CheckoutRequest) {
    this.checkouts.push(request);
    return { url: request.successUrl };
  }

  async createPortal(customerId: string) {
    return { url: `https://payments.invalid/portal/${encodeURIComponent(customerId)}` };
  }

  /** Builds the webhook request that the payment service would send for `event`. */
  async signWebhook(event: PaymentEvent, sentAt = Date.now()) {
    const body = JSON.stringify(event);
    const signature = await crypto.subtle.sign(
      'HMAC',
      await importKey(),
      encode(`${sentAt}.${body}`),
    );
    const headers = new Headers({
      'webhook-timestamp': String(sentAt),
      'webhook-signature': toHex(signature),
    });
    return { body, headers };
  }

  async readWebhook(rawBody: string, headers: Headers): Promise<PaymentEvent> {
    const sentAt = headers.get('webhook-timestamp') ?? '';
    const signature = headers.get('webhook-signature') ?? '';
    const valid = await crypto.subtle.verify(
      'HMAC',
      await importKey(),
      fromHex(signature),
      encode(`${sentAt}.${rawBody}`),
    );
    if (!valid) throw new InvalidWebhookError('Wrong signature');
    if (Math.abs(Date.now() - Number(sentAt)) > MAX_AGE_MS) {
      throw new InvalidWebhookError('Webhook is too old');
    }
    return JSON.parse(rawBody) as PaymentEvent;
  }
}
