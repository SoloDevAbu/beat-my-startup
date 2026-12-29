import type { ApiError, ErrorCode } from '@bms/shared';
import type { Context } from 'hono';
import type { ContentfulStatusCode } from 'hono/utils/http-status';
import type { Auth } from './auth.ts';
import type { Env, Services } from './services.ts';

export type AppEnv = { Bindings: Env; Variables: { services: Services; auth: Auth } };

export function fail(c: Context, status: ContentfulStatusCode, code: ErrorCode, message: string) {
  return c.json({ error: { code, message } } satisfies ApiError, status);
}
