import { InvalidWebhookError } from '@bms/shared';
import { describe, expect, it } from 'vitest';
import { DodoPaymentProvider } from './dodo.ts';
import { ResendEmailProvider } from './resend.ts';

const SECRET_BYTES = new TextEncoder().encode('not-a-real-secret-only-for-tests');
const toBase64 = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes));

/** Answers every request with `answer` and remembers what was asked. */
function network(answer: unknown, status = 200) {
  const requests: Request[] = [];
  const fetcher: typeof fetch = async (input, init) => {
    requests.push(new Request(input as string, init as RequestInit));
    return Response.json(answer, { status });
  };
  return { requests, fetcher };
}

const dodo = (net = network({})) =>
  new DodoPaymentProvider(
    {
      apiKey: 'key',
      webhookSecret: `whsec_${toBase64(SECRET_BYTES)}`,
      mode: 'test',
      launchProductId: 'pdt_launch',
      proProductId: 'pdt_pro',
    },
    net.fetcher,
  );

async function signed(type: string, data: unknown, sentAt = Math.floor(Date.now() / 1_000)) {
  const body = JSON.stringify({ type, timestamp: '2026-12-29T10:00:00.5Z', data });
  const key = await crypto.subtle.importKey(
    'raw',
    SECRET_BYTES,
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  const mac = await crypto.subtle.sign(
    'HMAC',
    key,
    new TextEncoder().encode(`evt_1.${sentAt}.${body}`),
  );
  const headers = new Headers({
    'webhook-id': 'evt_1',
    'webhook-timestamp': String(sentAt),
    'webhook-signature': `v1,A v2,x v1,${toBase64(new Uint8Array(mac))}`,
  });
  return { body, headers };
}
async function read(type: string, data: unknown, net = network({})) {
  const { body, headers } = await signed(type, data);
  return dodo(net).readWebhook(body, headers);
}

const base = { id: 'evt_1', occurredAt: Date.parse('2026-12-29T10:00:00.5Z'), accountId: 'ada' };
const launchPayment = {
  payment_id: 'pay_1',
  subscription_id: null,
  metadata: { account_id: 'ada', game_id: 'game' },
  product_cart: [{ product_id: 'pdt_launch', quantity: 1 }],
};
const subscription = {
  subscription_id: 'sub_1',
  product_id: 'pdt_pro',
  status: 'active',
  next_billing_date: '2027-01-29T10:00:00Z',
  cancel_at_next_billing_date: false,
  customer: { customer_id: 'cus_1' },
  metadata: { account_id: 'ada' },
};
const nextBilling = Date.parse(subscription.next_billing_date);

describe('Dodo webhooks', () => {
  it('refuses a changed, unsigned or old webhook', async () => {
    const { body, headers } = await signed('payment.succeeded', launchPayment);
    const provider = dodo();
    await expect(provider.readWebhook(`${body} `, headers)).rejects.toThrow(InvalidWebhookError);
    await expect(provider.readWebhook(body, new Headers())).rejects.toThrow(InvalidWebhookError);
    for (const wrong of ['', 'v1,A', `v1,${'A'.repeat(43)}=`]) {
      headers.set('webhook-signature', wrong);
      await expect(provider.readWebhook(body, headers)).rejects.toThrow('Wrong signature');
    }
    const old = await signed('payment.succeeded', launchPayment, 1_000);
    await expect(provider.readWebhook(old.body, old.headers)).rejects.toThrow('too old');
    old.headers.set('webhook-timestamp', 'soon');
    await expect(provider.readWebhook(old.body, old.headers)).rejects.toThrow('too old');
  });

  it('reads a Launch payment, and ignores other products and strangers', async () => {
    const launch = { ...base, reference: 'pay_1', gameId: 'game' };
    expect(await read('payment.succeeded', launchPayment)).toEqual({
      ...launch,
      type: 'launch.paid',
    });
    for (const change of [
      { product_cart: [{ product_id: 'pdt_cheap' }] },
      { metadata: {} },
      { subscription_id: 'sub_1' },
    ]) {
      expect(await read('payment.succeeded', { ...launchPayment, ...change })).toBeNull();
    }
    expect(await read('payment.failed', launchPayment)).toBeNull();
  });

  it.each([
    [{}, { type: 'pro.active', customerId: 'cus_1', paidUntil: nextBilling }],
    [{ cancel_at_next_billing_date: true }, { type: 'pro.canceled', endsAt: nextBilling }],
    [{ status: 'cancelled' }, { type: 'pro.canceled', endsAt: nextBilling }],
    [{ status: 'expired' }, { type: 'pro.canceled', endsAt: nextBilling }],
    [{ status: 'past_due' }, { type: 'pro.payment-failed' }],
    [{ status: 'on_hold' }, { type: 'pro.payment-failed' }],
  ])('reads a subscription with %o', async (change, expected) => {
    expect(await read('subscription.updated', { ...subscription, ...change })).toEqual({
      ...base,
      reference: 'sub_1',
      ...expected,
    });
  });

  it('ignores subscriptions that are not paid yet or not for Pro', async () => {
    for (const change of [{ status: 'pending' }, { product_id: 'pdt_other' }, { metadata: {} }]) {
      expect(await read('subscription.updated', { ...subscription, ...change })).toBeNull();
    }
  });

  it('asks which payment was refunded, and ignores a partial refund', async () => {
    const refund = { payment_id: 'pay_1', is_partial: false };
    const net = network(launchPayment);
    expect(await read('refund.succeeded', refund, net)).toEqual({
      ...base,
      type: 'launch.refunded',
      reference: 'pay_1',
      gameId: 'game',
    });
    expect(net.requests[0]?.url).toBe('https://test.dodopayments.com/payments/pay_1');
    const pro = network({ ...launchPayment, subscription_id: 'sub_1', product_cart: null });
    expect(await read('dispute.lost', { payment_id: 'pay_1' }, pro)).toEqual({
      ...base,
      type: 'pro.refunded',
      reference: 'sub_1',
    });
    const partial = { ...refund, is_partial: true };
    const some = network({ ...launchPayment, refund_status: 'partial' });
    expect(await read('refund.succeeded', partial, some)).toBeNull();
    const all = network({ ...launchPayment, refund_status: 'full' });
    expect(await read('refund.succeeded', partial, all)).toMatchObject({ type: 'launch.refunded' });
    // An error makes Dodo send the webhook again later.
    await expect(read('refund.succeeded', refund, network({}, 500))).rejects.toThrow('500');
  });
});

it('keeps Pro on when the refund is for a month that is over', async () => {
  const month = (ends_at: string) =>
    network({
      ...launchPayment,
      subscription_id: 'sub_1',
      service_periods: [{ subscription_id: 'sub_1', starts_at: '2026-11-01T00:00:00Z', ends_at }],
    });
  const refund = { payment_id: 'pay_1', is_partial: false };
  expect(await read('refund.succeeded', refund, month('2026-12-01T00:00:00Z'))).toBeNull();
  expect(await read('refund.succeeded', refund, month('2027-01-01T00:00:00Z'))).toMatchObject({
    type: 'pro.refunded',
  });
});

it('opens a Dodo checkout and customer portal', async () => {
  const net = network({ session_id: 'cks_1', checkout_url: 'https://checkout.example/1' });
  const request = {
    accountId: 'ada',
    email: 'ada@example.com',
    successUrl: 'https://bms.example/thanks',
    cancelUrl: 'https://bms.example/pricing',
  };
  const purchase = { plan: 'launch', gameId: 'game' } as const;
  expect(await dodo(net).createCheckout({ ...request, purchase })).toEqual({
    url: 'https://checkout.example/1',
  });
  expect(net.requests[0]?.headers.get('authorization')).toBe('Bearer key');
  expect(await net.requests[0]?.json()).toEqual({
    product_cart: [{ product_id: 'pdt_launch', quantity: 1 }],
    customer: { email: 'ada@example.com' },
    metadata: { account_id: 'ada', game_id: 'game' },
    return_url: 'https://bms.example/thanks',
    cancel_url: 'https://bms.example/pricing',
  });

  const portal = network({ link: 'https://portal.example/1' });
  const { url } = await dodo(portal).createPortal('cus_1', 'https://bms.example/dashboard');
  expect(url).toBe('https://portal.example/1');
  expect(portal.requests[0]?.url).toBe(
    'https://test.dodopayments.com/customers/cus_1/customer-portal/session?return_url=https%3A%2F%2Fbms.example%2Fdashboard',
  );
});

it('sends email through Resend, with one-click unsubscribe', async () => {
  const net = network({ id: 'sent_1' });
  const settings = { apiKey: 'key', from: 'Beat My Startup <boss@example.com>' };
  const message = {
    kind: 'prize-code',
    to: 'player@example.com',
    subject: 'Your prize',
    text: 'Code',
    html: '<p>Code</p>',
    unsubscribeUrl: 'https://bms.example/u/1',
    idempotencyKey: 'prize-1',
  } as const;
  expect(await new ResendEmailProvider(settings, net.fetcher).send(message)).toEqual({
    id: 'sent_1',
  });
  expect(net.requests[0]?.headers.get('idempotency-key')).toBe('prize-1');
  expect(await net.requests[0]?.json()).toEqual({
    from: settings.from,
    to: ['player@example.com'],
    subject: 'Your prize',
    text: 'Code',
    html: '<p>Code</p>',
    headers: {
      'List-Unsubscribe': '<https://bms.example/u/1>',
      'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click',
    },
  });
  const failing = new ResendEmailProvider(settings, network({ message: 'x' }, 422).fetcher);
  await expect(failing.send(message)).rejects.toThrow('422');
});
