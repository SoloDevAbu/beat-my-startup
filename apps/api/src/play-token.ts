import { type PlaySessionClaims, playSessionClaimsSchema } from '@bms/shared';
import type { Env } from './services.ts';

/** Public on purpose. It is used only together with fake services. */
const LOCAL_SECRET = 'local-play-sessions-this-is-not-a-secret';

function secretOf(env: Env): string {
  if (env.SERVICES === 'fake') return LOCAL_SECRET;
  if (!env.PLAY_SESSION_SECRET) throw new Error('PLAY_SESSION_SECRET must be set');
  return env.PLAY_SESSION_SECRET;
}

const importKey = (env: Env) =>
  crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(secretOf(env)),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign', 'verify'],
  );

const toBase64Url = (bytes: Uint8Array) =>
  btoa(String.fromCharCode(...bytes))
    .replaceAll('+', '-')
    .replaceAll('/', '_')
    .replaceAll('=', '');

const fromBase64Url = (text: string) =>
  Uint8Array.from(atob(text.replaceAll('-', '+').replaceAll('_', '/')), (c) => c.charCodeAt(0));

export async function createPlayToken(env: Env, claims: PlaySessionClaims): Promise<string> {
  const payload = toBase64Url(new TextEncoder().encode(JSON.stringify(claims)));
  const signature = await crypto.subtle.sign(
    'HMAC',
    await importKey(env),
    new TextEncoder().encode(payload),
  );
  return `${payload}.${toBase64Url(new Uint8Array(signature))}`;
}

/** The claims, or null when we did not sign this token. The caller checks the time. */
export async function readPlayToken(env: Env, token: string): Promise<PlaySessionClaims | null> {
  const [payload = '', signature = ''] = token.split('.');
  try {
    const isOurs = await crypto.subtle.verify(
      'HMAC',
      await importKey(env),
      fromBase64Url(signature),
      new TextEncoder().encode(payload),
    );
    if (!isOurs) return null;
    return playSessionClaimsSchema.parse(
      JSON.parse(new TextDecoder().decode(fromBase64Url(payload))),
    );
  } catch (error) {
    // Text that is not base64. Anything else, such as a missing secret, is our own mistake.
    if (error instanceof DOMException) return null;
    throw error;
  }
}
