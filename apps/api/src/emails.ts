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

const escapeHtml = (text: string) => text.replace(/[&<>"]/g, (char) => `&#${char.charCodeAt(0)};`);

/** The address is not proven yet, so the only text of the maker in it is the short boss name. */
export function verifyPlayerEmail(
  to: string,
  bossName: string,
  link: string,
  idempotencyKey: string,
): EmailMessage {
  const note = `The link works for ${LIMITS.prizeClaimHours} hours. If you did not play, ignore this email and we will forget your address.`;
  return {
    kind: 'verify-player-email',
    to,
    subject: 'Confirm your email to get your prize',
    text: `You beat ${bossName}! Open this link to get your prize:\n\n${link}\n\n${note}\n`,
    html: `<p>You beat ${escapeHtml(bossName)}!</p><p><a href="${escapeHtml(link)}">Get your prize</a></p><p>${note}</p>`,
    idempotencyKey,
  };
}

export function prizeCodeEmail({
  to,
  prize,
  game,
  dataUrl,
}: {
  to: string;
  prize: { label: string; code: string };
  game: { siteUrl: string; config: { productName: string } };
  dataUrl: string;
}): EmailMessage {
  const { productName } = game.config;
  return {
    kind: 'prize-code',
    to,
    subject: `Your prize from ${productName}`,
    text: `${prize.label}\n\nYour code: ${prize.code}\nUse it at ${game.siteUrl}\n\nStop news or delete your data: ${dataUrl}\n`,
    html: `<p>${escapeHtml(prize.label)}</p><p>Your code: <strong>${escapeHtml(prize.code)}</strong></p><p>Use it at <a href="${escapeHtml(game.siteUrl)}">${escapeHtml(productName)}</a></p><p><a href="${escapeHtml(dataUrl)}">Stop news or delete your data</a></p>`,
    unsubscribeUrl: dataUrl,
    idempotencyKey: `prize-${dataUrl}`,
  };
}
