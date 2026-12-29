import { createDb, paymentEvents } from '@bms/db';
import type { PaymentEvent } from '@bms/shared';
import { eq } from 'drizzle-orm';
import { type Context, Hono } from 'hono';
import { html } from 'hono/html';
import type { AppEnv } from './context.ts';
import { isLocal } from './dev-inbox.ts';
import { FakePaymentProvider } from './fakes/payments.ts';
import type { Env } from './services.ts';

const MONTH_MS = 30 * 86_400_000;
const CUSTOMER = 'fake-customer-';

const page = (title: string, body: unknown) => html`<!doctype html>
  <html lang="en">
    <title>${title}</title>
    <h1>${title}</h1>
    <p>This stands in for the payment service. No money moves.</p>
    ${body}
  </html>`;
const button = (action: string, label: string) =>
  html`<button name="action" value="${action}">${label}</button> `;

/**
 * The pages of the fake payment service: pay, renew, cancel and refund. They change nothing
 * themselves. Like a real service, they send a signed webhook, and only that gives access.
 */
export function devPayments(send: (request: Request, env: Env) => Response | Promise<Response>) {
  const fake = (c: Context<AppEnv>) => {
    const { payments } = c.get('services');
    return payments instanceof FakePaymentProvider ? payments : null;
  };

  async function sendWebhook(c: Context<AppEnv>, event: PaymentEvent) {
    const signed = await fake(c)?.signWebhook(event);
    if (!signed) throw new Error('The fake payment service is off');
    const url = new URL('/api/webhooks/payments', c.req.url);
    const response = await send(new Request(url, { method: 'POST', ...signed }), c.env);
    if (!response.ok) throw new Error(`The webhook was answered with ${response.status}`);
  }

  const routes = new Hono<AppEnv>();
  routes.use(async (c, next) => {
    if (!isLocal(c.req.url) || !fake(c)) return c.notFound();
    return next();
  });

  routes.get('/checkout/:id', (c) => {
    const checkout = fake(c)?.checkouts.get(c.req.param('id'));
    if (!checkout) return c.notFound();
    const buttons = html`${button('pay', 'Pay')}${button('cancel', 'Go back')}`;
    return c.html(page('Fake checkout', html`<form method="post">${buttons}</form>`));
  });

  routes.post('/checkout/:id', async (c) => {
    const checkout = fake(c)?.checkouts.get(c.req.param('id'));
    if (!checkout) return c.notFound();
    if ((await c.req.formData()).get('action') !== 'pay')
      return c.redirect(checkout.cancelUrl, 303);
    const { accountId, purchase } = checkout;
    const now = Date.now();
    // The same ids for the same checkout, so that paying twice is a repeated event.
    const event = { id: `paid-${c.req.param('id')}`, occurredAt: now, accountId };
    await sendWebhook(
      c,
      purchase.plan === 'launch'
        ? {
            ...event,
            type: 'launch.paid',
            reference: `payment-${c.req.param('id')}`,
            gameId: purchase.gameId,
          }
        : {
            ...event,
            type: 'pro.active',
            reference: `subscription-${c.req.param('id')}`,
            customerId: CUSTOMER + accountId,
            paidUntil: now + MONTH_MS,
          },
    );
    return c.redirect(checkout.successUrl, 303);
  });

  const subscription = async (c: Context<AppEnv>) => {
    const accountId = (c.req.param('customer') ?? '').slice(CUSTOMER.length);
    const rows = await createDb(c.env.DB)
      .select({ event: paymentEvents.event })
      .from(paymentEvents)
      .where(eq(paymentEvents.accountId, accountId));
    return rows
      .map((row) => row.event)
      .filter((event) => event.type === 'pro.active')
      .sort((a, b) => a.occurredAt - b.occurredAt)
      .at(-1);
  };

  routes.get('/portal/:customer', async (c) => {
    if (!(await subscription(c))) return c.notFound();
    return c.html(
      page(
        'Fake subscription',
        html`<form method="post">
            ${button('cancel', 'Cancel subscription')}${button('renew', 'Renew for a month')}
            ${button('fail', 'Fail the next payment')}${button('refund', 'Refund')}
          </form>
          <p><a href="/dashboard">Back</a></p>`,
      ),
    );
  });

  routes.post('/portal/:customer', async (c) => {
    const last = await subscription(c);
    if (!last) return c.notFound();
    const event = {
      id: crypto.randomUUID(),
      occurredAt: Date.now(),
      accountId: last.accountId,
      reference: last.reference,
    };
    const events: Record<string, PaymentEvent> = {
      cancel: { ...event, type: 'pro.canceled', endsAt: last.paidUntil },
      renew: { ...last, ...event, paidUntil: last.paidUntil + MONTH_MS },
      fail: { ...event, type: 'pro.payment-failed' },
      refund: { ...event, type: 'pro.refunded' },
    };
    const chosen = events[String((await c.req.formData()).get('action'))];
    if (!chosen) return c.notFound();
    await sendWebhook(c, chosen);
    return c.redirect('/dashboard', 303);
  });
  return routes;
}
