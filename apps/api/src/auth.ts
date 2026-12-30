import { LIMITS } from '@bms/core';
import { createDb, schema } from '@bms/db';
import { drizzleAdapter } from 'better-auth/adapters/drizzle';
import { APIError } from 'better-auth/api';
import { betterAuth } from 'better-auth/minimal';
import { magicLink } from 'better-auth/plugins/magic-link';
import { type Context, Hono } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { type AppEnv, fail } from './context.ts';
import { magicLinkEmail } from './emails.ts';
import { sha256 } from './hash.ts';
import { logError } from './log.ts';
import { claimDrafts } from './maker.ts';
import { hasRoom, networkOf, useLimit } from './rate-limit.ts';
import type { Env, Services } from './services.ts';

/** Public on purpose. It is used only together with fake services. */
const LOCAL_SECRET = 'local-development-only-this-is-not-a-secret';

export const googleIsSetUp = (env: Env) =>
  Boolean(env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET);

export function authSettings(env: Env, requestUrl: string) {
  if (env.SERVICES === 'fake') {
    // `pnpm dev` and `pnpm preview` use different ports, so follow the address in the browser.
    return { origin: new URL(requestUrl).origin, secret: LOCAL_SECRET };
  }
  if (!env.APP_ORIGIN || !env.BETTER_AUTH_SECRET) {
    throw new Error('APP_ORIGIN and BETTER_AUTH_SECRET must be set');
  }
  return { origin: env.APP_ORIGIN, secret: env.BETTER_AUTH_SECRET };
}

/** The address of the site, for full links. */
export const siteOrigin = (env: Env, requestUrl: string) => authSettings(env, requestUrl).origin;

/** Marks the browser that asked for a login link. */
const ASKED_COOKIE = 'bms_login';

/** Made for each request, because Workers do not allow sharing open work between requests. */
export function createAuth(env: Env, services: Services, requestUrl: string) {
  const db = createDb(env.DB);
  const { origin, secret } = authSettings(env, requestUrl);

  return betterAuth({
    appName: 'Beat My Startup',
    baseURL: origin,
    basePath: '/api/auth',
    secret,
    trustedOrigins: [origin],
    database: drizzleAdapter(db, { provider: 'sqlite', usePlural: true, schema }),
    // We never call Google again after login, so a leaked database must not hold usable tokens.
    account: { encryptOAuthTokens: true },
    telemetry: { enabled: false },
    // Better Auth would log a failed query with the email of the visitor. `app.onError` does not.
    logger: {
      log: (_level, message, ...details) => {
        console.error(message);
        details.forEach(logError);
      },
    },
    onAPIError: { throw: true },
    socialProviders: googleIsSetUp(env)
      ? {
          google: {
            clientId: env.GOOGLE_CLIENT_ID ?? '',
            clientSecret: env.GOOGLE_CLIENT_SECRET ?? '',
            prompt: 'select_account',
          },
        }
      : {},
    plugins: [
      magicLink({
        expiresIn: LIMITS.loginLinkMinutes * 60,
        storeToken: 'hashed',
        rateLimit: {
          max: LIMITS.loginTriesPerVisitor.max,
          window: LIMITS.loginTriesPerVisitor.windowSeconds,
        },
        sendMagicLink: async ({ email, token, url }, context) => {
          const address = email.toLowerCase();
          const network = networkOf(context?.headers?.get('cf-connecting-ip') ?? undefined);
          const ofNetwork = `login-emails:${network}`;
          // The visitor's own limit is lower and comes before the shared ones, so that one visitor
          // cannot use up the links of others. A full network is refused before that, because such
          // a try sends nothing and must not count for the visitor.
          const allowed =
            (await hasRoom(db, ofNetwork, LIMITS.loginEmailsPerNetwork)) &&
            (await useLimit(db, `login:${address}:${network}`, LIMITS.loginEmailsPerVisitor))
              .allowed &&
            // Otherwise one visitor could write to a new stranger every few seconds.
            (await useLimit(db, ofNetwork, LIMITS.loginEmailsPerNetwork)).allowed &&
            (await useLimit(db, `login:${address}`, LIMITS.loginEmailsPerAddress)).allowed;
          if (!allowed) {
            throw new APIError('TOO_MANY_REQUESTS', {
              message: 'We already sent several links. Please try again later.',
            });
          }
          context?.setCookie(ASKED_COOKIE, await sha256(token), {
            path: '/',
            httpOnly: true,
            sameSite: 'lax',
            secure: origin.startsWith('https:'),
            maxAge: LIMITS.loginLinkMinutes * 60,
          });
          // The link opens a page with a button. Mail scanners open links, and that would use up
          // a link that signs in directly. The part after # is never sent to a server.
          const link = new URL('/login/confirm', origin);
          link.hash = new URLSearchParams({
            token,
            next: new URL(url).searchParams.get('callbackURL') ?? '/',
          }).toString();
          await services.email.send(magicLinkEmail(email, link.href, token));
        },
      }),
    ],
    databaseHooks: {
      session: {
        create: {
          after: async (session, context) => {
            // Without this check, a stranger could trick a visitor into opening the stranger's own
            // login link, and the visitor's drafts would move to the stranger's account.
            if (context?.path === '/magic-link/verify') {
              const asked = context.getCookie(ASKED_COOKIE);
              if (!asked || asked !== (await sha256(String(context.query?.token)))) return;
            }
            await claimDrafts(db, session.userId, context?.headers ?? null);
          },
        },
      },
    },
    rateLimit: {
      enabled: true,
      customStorage: {
        consume: (key, rule) =>
          useLimit(db, `auth:${key}`, { max: rule.max, windowSeconds: rule.window }),
      },
    },
    advanced: {
      cookiePrefix: 'bms',
      // Off is the default, except in test runs. Set here so that tests check the real behaviour.
      disableOriginCheck: false,
      disableCSRFCheck: false,
      // Cloudflare sets this header itself and replaces whatever the visitor sent.
      ipAddress: { ipAddressHeaders: ['cf-connecting-ip'] },
    },
  });
}

export type Auth = ReturnType<typeof createAuth>;

/**
 * The parts of Better Auth that the site uses. It has about 25 more, such as changing a name or
 * reading Google tokens, and nobody here needs them.
 */
export const authRoutes = new Hono<AppEnv>()
  .use(
    bodyLimit({
      maxSize: 8_000,
      onError: (c) => fail(c, 413, 'invalid-request', 'This request was refused.'),
    }),
  )
  .on('POST', ['/sign-in/magic-link', '/sign-in/social', '/sign-out'], (c) =>
    c.get('auth').handler(c.req.raw),
  )
  .on('GET', ['/magic-link/verify', '/callback/google', '/error'], (c) =>
    c.get('auth').handler(c.req.raw),
  );

/** The only way to read the session. It also passes on the cookie of a session that was extended. */
export async function getSession(c: Context<AppEnv>) {
  const { response, headers } = await c
    .get('auth')
    .api.getSession({ headers: c.req.raw.headers, returnHeaders: true });
  for (const cookie of headers.getSetCookie()) c.header('set-cookie', cookie, { append: true });
  return response;
}
