import type { EmailMessage, PaymentEvent } from '@bms/shared';
import { InvalidWebhookError } from '@bms/shared';
import { describe, expect, it } from 'vitest';
import { FakeEmailProvider } from './email.ts';
import { FakePaymentProvider } from './payments.ts';

describe('fake email', () => {
  it('delivers once per idempotency key', async () => {
    const email = new FakeEmailProvider();
    const message: EmailMessage = {
      kind: 'magic-link',
      to: 'maker@example.com',
      subject: 'Sign in',
      text: 'Link',
      html: '<p>Link</p>',
      idempotencyKey: 'a',
    };
    await email.send(message);
    await email.send(message);
    await email.send({ ...message, idempotencyKey: 'b' });
    expect(email.outbox).toHaveLength(2);
  });
});

describe('fake payments', () => {
  const payments = new FakePaymentProvider();
  const event: PaymentEvent = {
    type: 'launch.paid',
    id: 'evt_1',
    occurredAt: 1,
    accountId: 'account',
    reference: 'pay_1',
    gameId: 'game',
  };

  it('reads a webhook that it signed', async () => {
    const { body, headers } = await payments.signWebhook(event);
    expect(await payments.readWebhook(body, headers)).toEqual(event);
  });

  it('rejects a changed body, a missing signature and an old webhook', async () => {
    const { body, headers } = await payments.signWebhook(event);
    const changed = body.replace('"game"', '"other"');
    await expect(payments.readWebhook(changed, headers)).rejects.toThrow(InvalidWebhookError);
    await expect(payments.readWebhook(body, new Headers())).rejects.toThrow(InvalidWebhookError);
    const old = await payments.signWebhook(event, Date.now() - 600_000);
    await expect(payments.readWebhook(old.body, old.headers)).rejects.toThrow('too old');
  });
});
