import { Hono } from 'hono';
import { html } from 'hono/html';
import type { AppEnv } from './context.ts';
import { FakeEmailProvider } from './fakes/email.ts';

const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]']);

/** Pages that act for a fake service must never answer on a real address. */
export const isLocal = (url: string) => LOCAL_HOSTS.has(new URL(url).hostname);

/**
 * Shows the emails that the fake service kept, so that signing in works with no keys. Emails hold
 * login links, so this needs both the fake service and a local address.
 */
export const devInbox = new Hono<AppEnv>().get('/', (c, next) => {
  const { email } = c.get('services');
  if (!isLocal(c.req.url) || !(email instanceof FakeEmailProvider)) return next();

  const messages = email.outbox.toReversed().map((message) => {
    const link = /https?:\/\/\S+/.exec(message.text)?.[0];
    return html`<article>
      <h2>${message.subject}</h2>
      <p>To: ${message.to}</p>
      <pre>${message.text}</pre>
      ${link ? html`<a href="${link}">Open the link</a>` : ''}
    </article>`;
  });
  return c.html(html`<!doctype html>
    <html lang="en">
      <title>Fake inbox</title>
      <h1>Fake inbox</h1>
      ${messages.length > 0 ? messages : html`<p>No emails yet.</p>`}
    </html>`);
});
