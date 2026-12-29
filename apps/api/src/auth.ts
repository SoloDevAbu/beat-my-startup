import { LIMITS } from '@bms/core';
import { createDb, schema } from '@bms/db';
import { drizzleAdapter } from 'better-auth/adapters/drizzle';
import { APIError } from 'better-auth/api';
import { betterAuth } from 'better-auth/minimal';
import { magicLink } from 'better-auth/plugins/magic-link';
import { magicLinkEmail } from './emails.ts';
import { claimDrafts } from './maker.ts';
import { useLimit } from './rate-limit.ts';
import type { Env, Services } from './services.ts';

/** Public on purpose. It is used only together with fake services. */
const LOCAL_SECRET = 'local-development-only-this-is-not-a-secret';

export const googleIsSetUp = (env: Env) =>
  Boolean(env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET);

function authSettings(env: Env, requestUrl: string) {
  if (env.SERVICES === 'fake') {
    // `pnpm dev` and `pnpm preview` use different ports, so follow the address in the browser.
    return { origin: new URL(requestUrl).origin, secret: LOCAL_SECRET };
  }
  if (!env.APP_ORIGIN || !env.BETTER_AUTH_SECRET) {
    throw new Error('APP_ORIGIN and BETTER_AUTH_SECRET must be set');
  }
  return { origin: env.APP_ORIGIN, secret: env.BETTER_AUTH_SECRET };
}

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
    telemetry: { enabled: false },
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
        sendMagicLink: async ({ email, token, url }) => {
          const key = `login-email:${email.toLowerCase()}`;
          const { allowed } = await useLimit(db, key, LIMITS.loginEmailsPerAddress);
          if (!allowed) {
            throw new APIError('TOO_MANY_REQUESTS', {
              message: 'We already sent several links to this address. Please try again later.',
            });
          }
          // The link opens a page with a button. Mail scanners open links, and that would use up
          // a link that signs in directly. The part after # is never sent to a server.
          const link = new URL('/login/confirm', origin);
          link.hash = new URLSearchParams({
            token,
            next: new URL(url).searchParams.get('callbackURL') ?? '/dashboard',
          }).toString();
          await services.email.send(magicLinkEmail(email, link.href, token));
        },
      }),
    ],
    databaseHooks: {
      session: {
        create: {
          after: async (session, context) => {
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
