import { z } from 'zod';

/** Returns every address a name points to. An empty list means the name does not exist. */
export type ResolveHost = (host: string, signal: AbortSignal) => Promise<string[]>;

/** Returns every TXT record of a name. An empty list means there are none. */
export type LookupTxt = (name: string, signal: AbortSignal) => Promise<string[]>;

const RECORD_TYPES = { A: 1, AAAA: 28, TXT: 16 } as const;

const answerSchema = z.object({
  Status: z.number(),
  Answer: z.array(z.object({ type: z.number(), data: z.string() })).optional(),
});

/** Uses Cloudflare's DNS over HTTPS. Works in Workers, browsers and Node. */
async function lookup(
  fetcher: typeof fetch,
  name: string,
  type: keyof typeof RECORD_TYPES,
  signal: AbortSignal,
) {
  const query = new URLSearchParams({ name, type });
  const response = await fetcher(`https://cloudflare-dns.com/dns-query?${query}`, {
    headers: { accept: 'application/dns-json' },
    signal,
  });
  if (!response.ok) throw new Error(`DNS lookup failed with status ${response.status}`);
  const body = answerSchema.parse(await response.json());
  // 0 is success and 3 is "no such name". Anything else means we don't know.
  if (body.Status !== 0 && body.Status !== 3) throw new Error(`DNS status ${body.Status}`);
  // The list also holds the CNAME steps on the way to the answer.
  return (body.Answer ?? [])
    .filter((record) => record.type === RECORD_TYPES[type])
    .map((record) => record.data);
}

export function createDnsResolver(fetcher: typeof fetch = fetch): ResolveHost {
  return async (host, signal) =>
    (
      await Promise.all([lookup(fetcher, host, 'A', signal), lookup(fetcher, host, 'AAAA', signal)])
    ).flat();
}

export function createTxtLookup(fetcher: typeof fetch = fetch): LookupTxt {
  return async (name, signal) =>
    (await lookup(fetcher, name, 'TXT', signal))
      // Long records arrive in quoted pieces: "first" "second".
      .map((data) => data.replace(/"\s+"/g, '').replace(/^"|"$/g, ''));
}
