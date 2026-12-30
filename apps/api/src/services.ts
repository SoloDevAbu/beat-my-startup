import { createAnthropicProvider, createSampleAi, type LookupTxt, type ReadText } from '@bms/ai';
import type { AiProvider, EmailProvider, PaymentProvider } from '@bms/shared';
import { FakeEmailProvider } from './fakes/email.ts';
import { FakePaymentProvider } from './fakes/payments.ts';
import { withSampleSites } from './fakes/sites.ts';
import { DodoPaymentProvider } from './providers/dodo.ts';
import { ResendEmailProvider } from './providers/resend.ts';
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

/** Everything that `SERVICES=real` needs. Google sign-in is not here, because it is optional. */
const REAL_SETTINGS = [
  /** Address of the site, for example https://example.com. */
  'APP_ORIGIN',
  'BETTER_AUTH_SECRET',
  /** Signs play sessions, so that a browser cannot make up its own. */
  'PLAY_SESSION_SECRET',
  /** Who may use /admin, separated by commas. Without one, nobody could take a boss down. */
  'ADMIN_EMAILS',
  'ANTHROPIC_API_KEY',
  'RESEND_API_KEY',
  'EMAIL_FROM',
  'DODO_PAYMENTS_API_KEY',
  'DODO_PAYMENTS_WEBHOOK_SECRET',
  'DODO_PAYMENTS_MODE',
  'DODO_LAUNCH_PRODUCT_ID',
  'DODO_PRO_PRODUCT_ID',
] as const;

export interface Env extends Partial<Record<(typeof REAL_SETTINGS)[number], string>> {
  DB: D1Database;
  /** The built web app. */
  ASSETS: { fetch(file: URL | Request): Promise<Response> };
  /** `fake` needs no keys. `real` needs every one of `REAL_SETTINGS`. */
  SERVICES: string;
  /** Set for a test site, so that search engines do not list it next to the real one. */
  HIDE_FROM_SEARCH?: string;
  /** Google sign-in is offered only when both are set. */
  GOOGLE_CLIENT_ID?: string;
  GOOGLE_CLIENT_SECRET?: string;
}

export function createServices(env: Env): Services {
  // Both kinds must be asked for by name. A missing setting can never turn on fakes in production,
  // or real money on a developer's computer.
  if (env.SERVICES === 'fake') {
    return {
      ai: createSampleAi(),
      email: new FakeEmailProvider(),
      payments: new FakePaymentProvider(),
      // Reading a website needs no key, so real addresses work here too.
      site: createSiteAccess(withSampleSites(internet), env.APP_ORIGIN),
    };
  }
  if (env.SERVICES !== 'real') throw new Error('SERVICES must be "fake" or "real"');

  const missing = REAL_SETTINGS.filter((name) => !env[name]);
  if (missing.length > 0) throw new Error(`Missing settings: ${missing.join(', ')}`);
  const setting = (name: (typeof REAL_SETTINGS)[number]) => env[name] ?? '';
  const mode = setting('DODO_PAYMENTS_MODE');
  if (mode !== 'test' && mode !== 'live') {
    throw new Error('DODO_PAYMENTS_MODE must be "test" or "live"');
  }
  // These mistakes would otherwise show up only after someone paid.
  if (!/^whsec_[A-Za-z0-9+/]{32,}=*$/.test(setting('DODO_PAYMENTS_WEBHOOK_SECRET'))) {
    throw new Error('DODO_PAYMENTS_WEBHOOK_SECRET must start with whsec_ and be complete');
  }
  if (!/^https:\/\/[^/?#]+$/.test(setting('APP_ORIGIN'))) {
    throw new Error('APP_ORIGIN must look like https://example.com, with no slash at the end');
  }
  for (const name of ['BETTER_AUTH_SECRET', 'PLAY_SESSION_SECRET'] as const) {
    if (setting(name).length < 32) throw new Error(`${name} needs at least 32 random characters`);
  }
  return {
    ai: createAnthropicProvider({ apiKey: setting('ANTHROPIC_API_KEY') }),
    email: new ResendEmailProvider({
      apiKey: setting('RESEND_API_KEY'),
      from: setting('EMAIL_FROM'),
    }),
    payments: new DodoPaymentProvider({
      apiKey: setting('DODO_PAYMENTS_API_KEY'),
      webhookSecret: setting('DODO_PAYMENTS_WEBHOOK_SECRET'),
      mode,
      launchProductId: setting('DODO_LAUNCH_PRODUCT_ID'),
      proProductId: setting('DODO_PRO_PRODUCT_ID'),
    }),
    site: createSiteAccess(internet, setting('APP_ORIGIN')),
  };
}
