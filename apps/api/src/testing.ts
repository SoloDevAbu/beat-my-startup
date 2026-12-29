import { readFile } from 'node:fs/promises';
import { createSampleAi, siteCacheKey } from '@bms/ai';
import { createDb, games } from '@bms/db';
import { createTestD1 } from '@bms/db/testing';
import { sampleBoss } from '@bms/shared/testing';
import { expect } from 'vitest';
import { createApp } from './app.ts';
import { FakeEmailProvider } from './fakes/email.ts';
import { FakePaymentProvider } from './fakes/payments.ts';
import { withSampleSites } from './fakes/sites.ts';
import { sha256 } from './hash.ts';
import type { Env, Services } from './services.ts';
import { createSiteAccess } from './site-access.ts';

const ORIGIN = 'http://localhost';

/** The whole API on an empty local database, with fake services that tests can look into. */
export async function createTestApi(extraEnv: Partial<Env> = {}) {
  const { d1, dispose } = await createTestD1();
  const db = createDb(d1);
  const email = new FakeEmailProvider();
  /** Websites and DNS records that tests put here are all that exists. */
  const pages = new Map<string, string>();
  const txtRecords = new Map<string, string[]>();
  const sites = withSampleSites({
    fetch: () => Promise.reject(new Error('Tests do not use the internet')),
    resolveHost: async (host) => (host === 'example.com' ? ['93.184.215.14'] : []),
    lookupTxt: async (name) => txtRecords.get(name) ?? [],
  });
  const openPage: typeof fetch = async (input, init) => {
    const page = pages.get(input instanceof Request ? input.url : String(input));
    if (page === undefined) return sites.fetch(input, init);
    return new Response(page, { headers: { 'content-type': 'text/html' } });
  };
  const payments = new FakePaymentProvider();
  const services: Services = {
    ai: createSampleAi(),
    email,
    payments,
    site: createSiteAccess({ ...sites, fetch: openPage }),
  };
  const app = createApp(() => services);
  // The page before the build, which has the same marks as the built one.
  const page = await readFile(new URL('../../web/index.html', import.meta.url), 'utf8');
  const ASSETS = { fetch: async () => new Response(page) };
  const env: Env = { DB: d1, ASSETS, SERVICES: 'fake', ...extraEnv };
  let visitors = 0;

  /** A browser of its own: it keeps cookies and has its own IP address. */
  function browser(network?: string) {
    const cookies = new Map<string, string>();
    visitors += 1;
    const ip = network ?? `192.0.2.${visitors}`;

    const request = async (path: string, init: { method?: string; json?: unknown } = {}) => {
      const headers = new Headers({ origin: ORIGIN, 'cf-connecting-ip': ip });
      if (cookies.size > 0) {
        headers.set('cookie', [...cookies].map(([name, value]) => `${name}=${value}`).join('; '));
      }
      if (init.json !== undefined) headers.set('content-type', 'application/json');
      const response = await app.request(
        new URL(path, ORIGIN).href,
        {
          method: init.method ?? (init.json === undefined ? 'GET' : 'POST'),
          headers,
          body: init.json === undefined ? null : JSON.stringify(init.json),
        },
        env,
      );
      for (const line of response.headers.getSetCookie()) {
        const [pair = ''] = line.split(';');
        const at = pair.indexOf('=');
        if (/max-age=0/i.test(line)) cookies.delete(pair.slice(0, at));
        else cookies.set(pair.slice(0, at), pair.slice(at + 1));
      }
      return response;
    };

    /** Follows the same steps as a person: ask for a link, open the email, press the button. */
    const signIn = async (address: string) => {
      const asked = await request('/api/auth/sign-in/magic-link', {
        json: { email: address, callbackURL: '/dashboard' },
      });
      expect(asked.status).toBe(200);
      const verified = await request(verifyPath(loginToken(address)));
      expect(verified.headers.get('location')).toBe(`${ORIGIN}/dashboard`);
    };
    return { request, signIn, cookies };
  }

  /** Adds a draft made in this browser before signing in. */
  async function makeDraft(
    { cookies }: ReturnType<typeof browser>,
    slug: string,
    siteUrl = 'https://example.com/',
  ) {
    const key = cookies.get('bms_maker') ?? (await sha256(crypto.randomUUID()));
    cookies.set('bms_maker', key);
    await db.insert(games).values({
      id: crypto.randomUUID(),
      slug,
      makerKeyHash: await sha256(key),
      siteUrl,
      siteKey: siteCacheKey(new URL(siteUrl)),
      config: sampleBoss,
      createdAt: new Date(),
      updatedAt: new Date(),
    });
  }

  /** The secret part of the newest login link sent to this address. */
  function loginToken(address: string): string {
    const message = email.outbox.findLast((m) => m.kind === 'magic-link' && m.to === address);
    const link = /https?:\/\/\S+/.exec(message?.text ?? '')?.[0] ?? '';
    const token = new URLSearchParams(new URL(link).hash.slice(1)).get('token');
    if (!token) throw new Error(`No login link was sent to ${address}`);
    return token;
  }

  return {
    app,
    env,
    db,
    services,
    pages,
    txtRecords,
    email,
    payments,
    browser,
    makeDraft,
    loginToken,
    dispose,
  };
}

export const verifyPath = (token: string) =>
  `/api/auth/magic-link/verify?${new URLSearchParams({
    token,
    callbackURL: '/dashboard',
    errorCallbackURL: '/login',
  })}`;
