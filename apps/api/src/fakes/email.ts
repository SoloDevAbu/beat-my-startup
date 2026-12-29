import type { EmailMessage, EmailProvider } from '@bms/shared';

/** Keeps emails in memory instead of sending them. */
export class FakeEmailProvider implements EmailProvider {
  readonly #sent = new Map<string, EmailMessage>();

  get outbox(): readonly EmailMessage[] {
    return [...this.#sent.values()];
  }

  async send(message: EmailMessage) {
    if (!this.#sent.has(message.idempotencyKey)) this.#sent.set(message.idempotencyKey, message);
    return { id: `fake-${message.idempotencyKey}` };
  }
}
