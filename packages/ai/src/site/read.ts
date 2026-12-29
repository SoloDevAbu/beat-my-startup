import type { ResolveHost } from './resolve.ts';
import { assertAllowedUrl, bareHost, isPublicIp, SiteError } from './url.ts';

const MAX_REDIRECTS = 5;
const MIN_READ_BYTES = 65_536;
const REDIRECT_STATUSES = new Set([301, 302, 303, 307, 308]);

export const SITE_LIMITS = {
  /** For the page, its stylesheets and every redirect together. */
  totalMs: 5_000,
  /** Counted after decompression, so a small file that unpacks to a huge one is cut off too. */
  pageBytes: 1_000_000,
  stylesheetBytes: 300_000,
} as const;

export interface SiteReaderOptions {
  fetch: typeof fetch;
  resolveHost: ResolveHost;
  /** Stops early, for example when the visitor leaves. The time limit always applies. */
  signal?: AbortSignal;
  timeoutMs?: number;
}

export interface TextFile {
  /** Where the file really was, after redirects. */
  url: URL;
  text: string;
}

interface ReadOptions {
  types: string[];
  maxBytes: number;
  /** Refuses redirects to another host. "www." does not make it another one. */
  sameHost?: boolean;
}

/**
 * Opens public web addresses only. The clock starts here, so make one reader per site. Every step, including each redirect, is checked by name and by
 * the addresses behind the name.
 *
 * The name is looked up once here and again by `fetch`, so a hostile name could change in between.
 * Deployed Workers close that gap: Cloudflare refuses to connect to private addresses.
 */
export function createSiteReader({
  fetch: fetcher,
  resolveHost,
  signal: stop,
  timeoutMs = SITE_LIMITS.totalMs,
}: SiteReaderOptions) {
  const timeout = AbortSignal.timeout(timeoutMs);
  const signal = stop ? AbortSignal.any([stop, timeout]) : timeout;
  const checkedHosts = new Map<string, Promise<void>>();

  const checkHost = (host: string) => {
    let check = checkedHosts.get(host);
    if (!check) {
      check = assertPublicHost(host, resolveHost, signal);
      checkedHosts.set(host, check);
    }
    return check;
  };

  /** Throws `SiteError`. A file that is too long is cut, not refused. */
  return async function readText(
    start: URL,
    { types, maxBytes, sameHost }: ReadOptions,
  ): Promise<TextFile> {
    let url = start;
    try {
      for (let step = 0; step <= MAX_REDIRECTS; step++) {
        assertAllowedUrl(url);
        await checkHost(url.hostname);
        const response = await fetcher(url.href, {
          // Following redirects ourselves is what lets us check each one.
          redirect: 'manual',
          signal,
          headers: {
            accept: types.join(','),
            'accept-language': 'en',
            'user-agent': 'Mozilla/5.0 (compatible; BeatMyStartupBot/1.0)',
          },
        });

        const location = response.headers.get('location');
        if (REDIRECT_STATUSES.has(response.status) && location) {
          await response.body?.cancel();
          url = new URL(location, url);
          if (sameHost && bareHost(url) !== bareHost(start)) {
            throw new SiteError('unreadable', 'The address leads to another website');
          }
          continue;
        }

        const contentType = response.headers.get('content-type') ?? '';
        const type = contentType.split(';')[0]?.trim().toLowerCase() ?? '';
        if (!response.ok || !types.includes(type)) {
          await response.body?.cancel();
          throw new SiteError(
            'unreadable',
            response.ok ? 'The address is not a web page' : `The site answered ${response.status}`,
          );
        }
        const bytes = await readUpTo(response, maxBytes);
        return { url, text: decode(bytes, contentType) };
      }
    } catch (error) {
      if (error instanceof SiteError) throw error;
      throw new SiteError(
        'unreadable',
        signal.aborted ? 'The site took too long to answer' : 'The site could not be opened',
      );
    }
    throw new SiteError('unreadable', 'The site redirects too many times');
  };
}

export type ReadText = ReturnType<typeof createSiteReader>;

async function assertPublicHost(host: string, resolveHost: ResolveHost, signal: AbortSignal) {
  const addresses = await resolveHost(host, signal);
  if (addresses.length === 0) throw new SiteError('not-found', 'This website does not exist');
  // One private address is enough to refuse: we can't choose which one `fetch` will use.
  if (!addresses.every(isPublicIp)) {
    throw new SiteError('not-allowed', 'The address is not a public website');
  }
}

/** Standard, and tested in Workers, but Cloudflare's types do not list `min` yet. */
interface ByteReader {
  read(
    view: Uint8Array<ArrayBuffer>,
    options: { min: number },
  ): Promise<{ done: boolean; value: Uint8Array<ArrayBuffer> | undefined }>;
  cancel(): Promise<void>;
}

/**
 * Fills one buffer and asks for large pieces. Keeping many tiny pieces instead lets a hostile server
 * use gigabytes of memory in Workers with a small file. Node does not show that problem.
 */
async function readUpTo(response: Response, maxBytes: number): Promise<Uint8Array> {
  const reader = response.body?.getReader({ mode: 'byob' }) as ByteReader | undefined;
  if (!reader) return new Uint8Array();
  let buffer = new ArrayBuffer(maxBytes);
  let size = 0;
  while (size < maxBytes) {
    const left = maxBytes - size;
    const { done, value } = await reader.read(new Uint8Array(buffer, size, left), {
      min: Math.min(MIN_READ_BYTES, left),
    });
    // Reading hands the buffer over and gives it back.
    if (value) {
      buffer = value.buffer;
      size += value.byteLength;
    }
    if (done) break;
  }
  // Stops the download. Does nothing when the file already ended.
  await reader.cancel();
  return new Uint8Array(buffer, 0, size);
}

function decode(bytes: Uint8Array, contentType: string): string {
  const charset =
    /charset=["']?([\w-]+)/i.exec(contentType)?.[1] ??
    // A page may name its charset only in its own first lines, which are plain ASCII.
    /<meta[^>]+charset=["']?([\w-]+)/i.exec(
      new TextDecoder().decode(bytes.subarray(0, 1_024)),
    )?.[1];
  try {
    return new TextDecoder(charset ?? 'utf-8').decode(bytes);
  } catch {
    return new TextDecoder().decode(bytes);
  }
}
