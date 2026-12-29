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

/** Goes to the admins. It has none of the stranger's text, which could imitate our own words. */
export function removalRequestEmail(
  to: string,
  adminPage: string,
  requestId: string,
): EmailMessage {
  return {
    kind: 'removal-request',
    to,
    subject: 'Someone asks to remove a game',
    text: `Someone asks to remove a game.\n\nSee the request: ${adminPage}\n`,
    html: `<p>Someone asks to remove a game. <a href="${adminPage}">See the request</a></p>`,
    idempotencyKey: `${requestId}:${to}`,
  };
}

const escapeHtml = (text: string) => text.replace(/[&<>"]/g, (char) => `&#${char.charCodeAt(0)};`);

/** Nobody has proven this address yet, so the email holds no text that a maker wrote. */
export function verifyPlayerEmail(to: string, link: string, idempotencyKey: string): EmailMessage {
  const note = `The link works for ${LIMITS.prizeClaimHours} hours. If you did not play, ignore this email and we will forget your address.`;
  return {
    kind: 'verify-player-email',
    to,
    subject: 'Confirm your email to get your prize',
    text: `You beat the boss! Open this link to get your prize:\n\n${link}\n\n${note}\n`,
    html: `<p>You beat the boss!</p><p><a href="${escapeHtml(link)}">Get your prize</a></p><p>${note}</p>`,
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
    html: `<p>${escapeHtml(prize.label)}</p><p>Your code: <strong>${escapeHtml(prize.code)}</strong></p><p>Use it at <a href="${escapeHtml(game.siteUrl)}">${escapeHtml(new URL(game.siteUrl).hostname)}</a></p><p><a href="${escapeHtml(dataUrl)}">Stop news or delete your data</a></p>`,
    unsubscribeUrl: dataUrl,
    idempotencyKey: `prize-${dataUrl}`,
  };
}
