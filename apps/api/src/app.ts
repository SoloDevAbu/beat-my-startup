import { createDb, games } from '@bms/db';
import { type ApiError, type ErrorCode, publicGameSchema, slugSchema } from '@bms/shared';
import { and, eq } from 'drizzle-orm';
import { type Context, Hono } from 'hono';
import { secureHeaders } from 'hono/secure-headers';
import type { Env, Services } from './services.ts';

type AppEnv = { Bindings: Env; Variables: { services: Services } };

function fail(c: Context, status: 400 | 404 | 500, code: ErrorCode, message: string) {
  return c.json({ error: { code, message } } satisfies ApiError, status);
}

/** `getServices` is a parameter so that tests can pass and inspect their own fakes. */
export function createApp(getServices: (env: Env) => Services) {
  const app = new Hono<AppEnv>();
  app.use(secureHeaders());
  app.use(async (c, next) => {
    c.set('services', getServices(c.env));
    await next();
  });

  app.get('/api/health', async (c) => {
    await c.env.DB.prepare('SELECT 1 FROM games LIMIT 1').run();
    return c.json({ ok: true });
  });

  app.get('/api/games/:slug', async (c) => {
    const slug = slugSchema.safeParse(c.req.param('slug'));
    const notFound = () => fail(c, 404, 'not-found', 'This game does not exist.');
    if (!slug.success) return notFound();

    const [game] = await createDb(c.env.DB)
      .select()
      .from(games)
      .where(and(eq(games.slug, slug.data), eq(games.status, 'published')));
    if (!game) return notFound();

    // Plans do not exist yet, so every game is shown as a free one.
    const free = { sponsored: false, showBranding: true, hasPrize: false, collectsEmail: false };
    return c.json(publicGameSchema.parse({ ...game, ...free }));
  });

  app.notFound((c) => fail(c, 404, 'not-found', 'There is nothing here.'));
  app.onError((error, c) => {
    console.error(error);
    return fail(c, 500, 'internal', 'Something went wrong. Please try again.');
  });
  return app;
}
