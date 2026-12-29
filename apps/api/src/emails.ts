import { LIMITS } from '@bms/core';
import type { EmailMessage } from '@bms/shared';

export function magicLinkEmail(to: string, link: string, idempotencyKey: string): EmailMessage {
  const note = `It works once, for ${LIMITS.loginLinkMinutes} minutes. If you did not ask for it, ignore this email.`;
  return {
    kind: 'magic-link',
    to,
    subject: 'Your Beat My Startup sign-in link',
    text: `Open this link to sign in:\n\n${link}\n\n${note}\n`,
    html: `<p><a href="${link.replaceAll('&', '&amp;')}">Sign in to Beat My Startup</a></p><p>${note}</p>`,
    idempotencyKey,
  };
}
