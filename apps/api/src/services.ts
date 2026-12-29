import {
  createDnsResolver,
  createSiteReader,
  createTxtLookup,
  FakeAiProvider,
  type LookupTxt,
  type ReadText,
} from '@bms/ai';
import type { AiProvider, EmailProvider, PaymentProvider } from '@bms/shared';
import { sampleBoss } from '@bms/shared/testing';
import { FakeEmailProvider } from './fakes/email.ts';
import { FakePaymentProvider } from './fakes/payments.ts';

/** Every outside service the API uses. Routes get these and never create their own. */
export interface Services {
  ai: AiProvider;
  email: EmailProvider;
  payments: PaymentProvider;
  site: SiteAccess;
}

/** How the API reads other people's websites. */
export interface SiteAccess {
  /** Makes a reader for one site. Its time limit starts now. */
  open(signal?: AbortSignal): ReadText;
  lookupTxt: LookupTxt;
}

export interface Env {
  DB: D1Database;
  /** The built web app. */
  ASSETS: { fetch(url: URL): Promise<Response> };
  /** `fake` needs no keys. Anything else must be a real setup. */
  SERVICES: string;
  /** Address of the site, for example https://example.com. Not used with fake services. */
  APP_ORIGIN?: string;
  BETTER_AUTH_SECRET?: string;
  /** Google sign-in is offered only when both are set. */
  GOOGLE_CLIENT_ID?: string;
  GOOGLE_CLIENT_SECRET?: string;
}

/** Needs no key, so it is the same with fake services. */
const publicSites: SiteAccess = {
  open: (signal) =>
    createSiteReader({
      fetch: (...args) => fetch(...args),
      resolveHost: createDnsResolver((...args) => fetch(...args)),
      ...(signal && { signal }),
    }),
  lookupTxt: createTxtLookup((...args) => fetch(...args)),
};

export function createServices(env: Env): Services {
  // Fakes must be asked for by name, so a missing setting can never turn them on in production.
  if (env.SERVICES !== 'fake') throw new Error('Real services are not set up yet');
  const { version: _v, palette: _p, difficulty: _d, ...draft } = sampleBoss;
  return {
    ai: new FakeAiProvider(JSON.stringify(draft)),
    email: new FakeEmailProvider(),
    payments: new FakePaymentProvider(),
    site: publicSites,
  };
}
