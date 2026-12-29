import type { games } from '@bms/db';
import type { ApiError, ErrorCode } from '@bms/shared';
import type { Context } from 'hono';
import type { ContentfulStatusCode } from 'hono/utils/http-status';
import type { z } from 'zod';
import type { Auth } from './auth.ts';
import type { Env, Services } from './services.ts';

export type AppEnv = {
  Bindings: Env;
  Variables: {
    services: Services;
    auth: Auth;
    /** Set only behind the check in `my-games.ts`, so it always belongs to the maker. */
    game: typeof games.$inferSelect;
    /** Set only for the domain check: who says that `site` is theirs. */
    claim: { ownerId: string; site: URL; token: string };
  };
};

export function fail(c: Context, status: ContentfulStatusCode, code: ErrorCode, message: string) {
  return c.json({ error: { code, message } } satisfies ApiError, status);
}

/** The checked request body, or null when it is not what the route expects. */
export async function readJson<T>(c: Context, schema: z.ZodType<T>): Promise<T | null> {
  const parsed = schema.safeParse(await c.req.json().catch(() => null));
  return parsed.success ? parsed.data : null;
}

/** For text by a maker that breaks the content rules. */
export const refuseText = (c: Context, text: string) =>
  fail(
    c,
    400,
    'invalid-request',
    `Please change “${text}”. Texts are about the product, without insults, politics or links. A name with a dot must be the address of your site.`,
  );
