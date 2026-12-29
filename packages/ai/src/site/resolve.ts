import { z } from 'zod';

/** Returns every address a name points to. An empty list means the name does not exist. */
export type ResolveHost = (host: string, signal: AbortSignal) => Promise<string[]>;

const RECORD_TYPES = { A: 1, AAAA: 28 } as const;

const answerSchema = z.object({
  Status: z.number(),
  Answer: z.array(z.object({ type: z.number(), data: z.string() })).optional(),
});

/** Looks names up with Cloudflare's DNS over HTTPS. Works in Workers, browsers and Node. */
export function createDnsResolver(fetcher: typeof fetch = fetch): ResolveHost {
  const lookup = async (host: string, type: keyof typeof RECORD_TYPES, signal: AbortSignal) => {
    const query = new URLSearchParams({ name: host, type });
    const response = await fetcher(`https://cloudflare-dns.com/dns-query?${query}`, {
      headers: { accept: 'application/dns-json' },
      signal,
    });
    if (!response.ok) throw new Error(`DNS lookup failed with status ${response.status}`);
    const body = answerSchema.parse(await response.json());
    // 0 is success and 3 is "no such name". Anything else means we don't know.
    if (body.Status !== 0 && body.Status !== 3) throw new Error(`DNS status ${body.Status}`);
    // The list also holds the CNAME steps on the way to the address.
    return (body.Answer ?? [])
      .filter((record) => record.type === RECORD_TYPES[type])
      .map((record) => record.data);
  };

  return async (host, signal) =>
    (await Promise.all([lookup(host, 'A', signal), lookup(host, 'AAAA', signal)])).flat();
}
