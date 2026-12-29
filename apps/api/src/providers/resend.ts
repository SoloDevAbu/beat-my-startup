import type { EmailMessage, EmailProvider } from '@bms/shared';
import { z } from 'zod';

const TIMEOUT_MS = 10_000;

/** Written against the public Resend docs. Not yet tried with a real key. */
export class ResendEmailProvider implements EmailProvider {
  readonly #settings: { apiKey: string; from: string };
  readonly #fetch: typeof fetch;

  constructor(
    /** `from` needs a domain that is verified at Resend, such as `Name <boss@example.com>`. */
    settings: { apiKey: string; from: string },
    fetcher: typeof fetch = (...args) => fetch(...args),
  ) {
    this.#settings = settings;
    this.#fetch = fetcher;
  }

  async send(message: EmailMessage) {
    const { to, subject, text, html, unsubscribeUrl, idempotencyKey } = message;
    const response = await this.#fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        authorization: `Bearer ${this.#settings.apiKey}`,
        'content-type': 'application/json',
        'idempotency-key': idempotencyKey,
      },
      body: JSON.stringify({
        from: this.#settings.from,
        to: [to],
        subject,
        text,
        html,
        ...(unsubscribeUrl && {
          headers: {
            'List-Unsubscribe': `<${unsubscribeUrl}>`,
            'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click',
          },
        }),
      }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    // The answer can repeat the address, so keep it out of the logs.
    if (!response.ok) throw new Error(`Resend answered with ${response.status}`);
    return z.object({ id: z.string() }).parse(await response.json());
  }
}
