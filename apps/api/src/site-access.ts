import {
  createDnsResolver,
  createSiteReader,
  createTxtLookup,
  type LookupTxt,
  type ResolveHost,
  SiteError,
} from '@bms/ai';
import type { SiteAccess } from './services.ts';

/** How to reach websites. Tests and local development replace parts of it. */
export interface Network {
  fetch: typeof fetch;
  resolveHost: ResolveHost;
  lookupTxt: LookupTxt;
}

export const internet: Network = {
  // Workers refuse a `fetch` that is called as a method of another object.
  fetch: (input, init) => fetch(input, init),
  resolveHost: createDnsResolver((input, init) => fetch(input, init)),
  lookupTxt: createTxtLookup((input, init) => fetch(input, init)),
};

/**
 * Our own addresses are refused, also after a redirect: Cloudflare's protection against private
 * addresses does not cover calls that a Worker makes to its own domain.
 */
export function createSiteAccess(
  { fetch, resolveHost, lookupTxt }: Network,
  appOrigin?: string,
): SiteAccess {
  const ownHost = appOrigin && new URL(appOrigin).hostname.replace(/^www\./, '');
  return {
    lookupTxt,
    open: (signal) =>
      createSiteReader({
        fetch,
        ...(signal && { signal }),
        resolveHost: async (host, stop) => {
          if (ownHost && `.${host.replace(/\.$/, '')}`.endsWith(`.${ownHost}`)) {
            throw new SiteError('not-allowed', 'This is our own website');
          }
          return resolveHost(host, stop);
        },
      }),
  };
}
