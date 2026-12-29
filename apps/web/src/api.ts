import { apiErrorSchema, type PublicGame, publicGameSchema } from '@bms/shared';

/** An error whose message can be shown to people. */
export class ApiRequestError extends Error {
  override name = 'ApiRequestError';
}

export async function fetchGame(slug: string, signal: AbortSignal): Promise<PublicGame> {
  const response = await fetch(`/api/games/${encodeURIComponent(slug)}`, { signal });
  const body: unknown = await response.json().catch(() => null);
  if (response.ok) return publicGameSchema.parse(body);
  const parsed = apiErrorSchema.safeParse(body);
  throw new ApiRequestError(
    parsed.success ? parsed.data.error.message : 'Something went wrong. Please try again.',
  );
}
