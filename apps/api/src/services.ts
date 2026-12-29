import { createSampleAi, type LookupTxt, type ReadText } from '@bms/ai';
import type { AiProvider, EmailProvider, PaymentProvider } from '@bms/shared';
import { FakeEmailProvider } from './fakes/email.ts';
import { FakePaymentProvider } from './fakes/payments.ts';
import { withSampleSites } from './fakes/sites.ts';
import { createSiteAccess, internet } from './site-access.ts';

/** Every outside service the API uses. Routes get these and never create their own. */
export interface Services {
  ai: AiProvider;
  email: EmailProvider;
  payments: PaymentProvider;
  site: SiteAccess;
}

/** How the API reads other people's websites. */
export interface SiteAccess {
  /** Makes a reader for one website. Its time limit starts now. */
  open: (signal?: AbortSignal) => ReadText;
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
  /** Signs play sessions, so that a browser cannot make up its own. */
  PLAY_SESSION_SECRET?: string;
  /** Email addresses that may use /admin, separated by commas. */
  ADMIN_EMAILS?: string;
  /** Google sign-in is offered only when both are set. */
  GOOGLE_CLIENT_ID?: string;
  GOOGLE_CLIENT_SECRET?: string;
}

export function createServices(env: Env): Services {
  // Fakes must be asked for by name, so a missing setting can never turn them on in production.
  if (env.SERVICES !== 'fake') throw new Error('Real services are not set up yet');
  return {
    ai: createSampleAi(),
    email: new FakeEmailProvider(),
    payments: new FakePaymentProvider(),
    // Reading a website needs no key, so real addresses work here too.
    site: createSiteAccess(withSampleSites(internet), env.APP_ORIGIN),
  };
}
