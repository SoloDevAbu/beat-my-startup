import { apiErrorSchema, type Me, meSchema, type PublicGame, publicGameSchema } from '@bms/shared';

/** An error whose message can be shown to people. */
export class ApiRequestError extends Error {
  override name = 'ApiRequestError';
}

/** Text for any failure. Errors we did not write ourselves are too technical to show. */
export const messageOf = (error: unknown) =>
  error instanceof ApiRequestError ? error.message : 'Something went wrong. Please try again.';

async function request(path: string, init?: RequestInit): Promise<unknown> {
  const response = await fetch(path, init);
  const body: unknown = await response.json().catch(() => null);
  if (response.ok) return body;
  const parsed = apiErrorSchema.safeParse(body);
  if (parsed.success) throw new ApiRequestError(parsed.data.error.message);
  // The login library has its own error format, so give the one case people can hit.
  if (response.status === 429) {
    throw new ApiRequestError('Too many tries. Please wait a while and try again.');
  }
  throw new Error(`Status ${response.status}`);
}

const send = (path: string, body: unknown) =>
  request(path, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });

export const fetchGame = async (slug: string, signal: AbortSignal): Promise<PublicGame> =>
  publicGameSchema.parse(await request(`/api/games/${encodeURIComponent(slug)}`, { signal }));

export const fetchMe = async (signal: AbortSignal): Promise<Me> =>
  meSchema.parse(await request('/api/me', { signal }));

export const sendLoginLink = (email: string, next: string) =>
  send('/api/auth/sign-in/magic-link', { email, callbackURL: next });

/** Returns the Google address to open. */
export async function startGoogleLogin(next: string): Promise<string> {
  const body = await send('/api/auth/sign-in/social', {
    provider: 'google',
    callbackURL: next,
    errorCallbackURL: '/login',
  });
  const url = (body as { url?: unknown } | null)?.url;
  if (typeof url !== 'string') throw new Error('Google sign-in returned no address');
  return url;
}

export const signOut = () => send('/api/auth/sign-out', {});
