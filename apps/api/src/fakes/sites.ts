import type { Network } from '../site-access.ts';

/** What the made-up websites show, by host. Filled through /api/dev/sites. */
export const samplePages = new Map<string, string>();

/**
 * Adds small made-up websites. Names that end in ".example" never exist on the internet, so they are
 * free to use, for example "taskly.example".
 */
export function withSampleSites({ fetch, resolveHost, lookupTxt }: Network): Network {
  const isSample = (host: string) => host.endsWith('.example');
  return {
    lookupTxt,
    fetch: async (input, init) => {
      const { hostname } = new URL(input instanceof Request ? input.url : input);
      if (!isSample(hostname)) return fetch(input, init);
      // An empty page, so the product is named after the address.
      return new Response(samplePages.get(hostname) ?? '<!doctype html>', {
        headers: { 'content-type': 'text/html' },
      });
    },
    resolveHost: async (host, signal) =>
      isSample(host) ? ['93.184.215.14'] : resolveHost(host, signal),
  };
}
