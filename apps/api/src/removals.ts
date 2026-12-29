import { LIMITS } from '@bms/core';
import { createDb, removalRequests } from '@bms/db';
import { createRemovalSchema } from '@bms/shared';
import { Hono } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { csrf } from 'hono/csrf';
import { adminEmails } from './admin.ts';
import { siteOrigin } from './auth.ts';
import { type AppEnv, fail, readJson } from './context.ts';
import { removalRequestEmail } from './emails.ts';
import { useLimit, visitorNetwork } from './rate-limit.ts';

/** POST /api/removals. Anyone can ask, so nothing is hidden until an admin has looked. */
export const removals = new Hono<AppEnv>()
  .use(csrf())
  .post('/', bodyLimit({ maxSize: 16_000 }), async (c) => {
    const body = await readJson(c, createRemovalSchema);
    if (!body) {
      return fail(
        c,
        400,
        'invalid-request',
        'Please enter a web address, such as example.com, and a correct email.',
      );
    }
    const db = createDb(c.env.DB);
    const { allowed } = await useLimit(
      db,
      `removal:${visitorNetwork(c)}`,
      LIMITS.removalRequestsPerVisitor,
    );
    if (!allowed) {
      return fail(
        c,
        429,
        'rate-limited',
        'This request was not saved: you sent several today. Please try again tomorrow, or put all addresses into one request.',
      );
    }
    const id = crypto.randomUUID();
    await db.insert(removalRequests).values({ ...body, id, createdAt: new Date() });

    const adminPage = new URL('/admin', siteOrigin(c.env, c.req.url)).href;
    const emails = adminEmails(c.env).map((to) =>
      c.get('services').email.send(removalRequestEmail(to, adminPage, id)),
    );
    // The request is saved, so a failed email must not look like a failed request.
    for (const result of await Promise.allSettled(emails)) {
      if (result.status === 'rejected') console.error(result.reason);
    }
    return c.json({ ok: true }, 201);
  });
