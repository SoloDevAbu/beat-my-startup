import { Hono } from 'hono';
import { z } from 'zod';
import { type AppEnv, readJson } from './context.ts';
import { isLocal } from './dev-inbox.ts';
import { samplePages } from './fakes/sites.ts';

const pageSchema = z.strictObject({ host: z.string().endsWith('.example'), html: z.string() });

/**
 * Changes what a made-up website shows, so that proving a site can be tried with no real site.
 * For example, add the tag from the edit page:
 * curl localhost:8787/api/dev/sites --json '{"host":"taskly.example","html":"<head>…</head>"}'
 */
export const devSites = new Hono<AppEnv>().post('/', async (c, next) => {
  if (!isLocal(c.req.url) || c.env.SERVICES !== 'fake') return next();
  const page = await readJson(c, pageSchema);
  if (!page) return c.json({ ok: false }, 400);
  samplePages.set(page.host, page.html);
  return c.json({ ok: true });
});
