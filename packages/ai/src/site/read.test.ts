import { describe, expect, it, vi } from 'vitest';
import { createSiteReader } from './read.ts';
import { createDnsResolver } from './resolve.ts';

const HTML = { types: ['text/html'], maxBytes: 1_000 };
const page = (body: BodyInit, type = 'text/html') =>
  new Response(body, { headers: { 'content-type': type } });
const redirect = (location: string, status = 302) =>
  new Response(null, { status, headers: { location } });

function setup(
  pages: Record<string, () => Response>,
  dns: Record<string, string[]> = {},
  limits: { signal?: AbortSignal; timeoutMs?: number } = {},
) {
  const fetcher = vi.fn(async (input: string | URL | Request, _init?: RequestInit) => {
    const respond = pages[String(input)];
    if (!respond) throw new TypeError('connection refused');
    return respond();
  });
  const resolveHost = vi.fn(async (host: string) => dns[host] ?? ['93.184.215.14']);
  const read = createSiteReader({ fetch: fetcher as typeof fetch, resolveHost, ...limits });
  return { fetcher, resolveHost, read: (url: string) => read(new URL(url), HTML) };
}

const fails = (reason: string) => expect.objectContaining({ name: 'SiteError', reason });

describe('site reader', () => {
  it('follows redirects itself and reports the final address', async () => {
    const { read, fetcher, resolveHost } = setup({
      'http://a.com/': () => redirect('https://a.com/', 301),
      'https://a.com/': () => redirect('/home'),
      'https://a.com/home': () => page('<h1>Hi</h1>', 'Text/HTML; charset=utf-8'),
    });
    const file = await read('http://a.com/');
    expect(file.url.href).toBe('https://a.com/home');
    expect(file.text).toBe('<h1>Hi</h1>');
    for (const [, init] of fetcher.mock.calls) expect(init?.redirect).toBe('manual');
    expect(resolveHost).toHaveBeenCalledTimes(1);
  });

  it.each([
    'http://127.0.0.1/',
    'http://169.254.169.254/latest/meta-data',
    'http://localhost/',
    'file:///etc/passwd',
    'https://user:pass@b.com/',
    'https://b.com:8080/',
    '//[::1]/',
  ])('does not follow a redirect to %s', async (target) => {
    const { read, fetcher } = setup({ 'https://a.com/': () => redirect(target) });
    await expect(read('https://a.com/')).rejects.toEqual(fails('not-allowed'));
    expect(fetcher).toHaveBeenCalledTimes(1);
  });

  it('refuses a name that points to a private address, before opening it', async () => {
    const { read, fetcher } = setup({}, { 'evil.com': ['93.184.215.14', '10.0.0.5'] });
    await expect(read('https://evil.com/')).rejects.toEqual(fails('not-allowed'));
    expect(fetcher).not.toHaveBeenCalled();
  });

  it('checks the name behind a redirect too', async () => {
    const { read, fetcher } = setup(
      { 'https://a.com/': () => redirect('https://evil.com/') },
      { 'evil.com': ['::1'] },
    );
    await expect(read('https://a.com/')).rejects.toEqual(fails('not-allowed'));
    expect(fetcher).toHaveBeenCalledTimes(1);
  });

  it('stops a redirect loop', async () => {
    const { read, fetcher } = setup({ 'https://a.com/': () => redirect('/') });
    await expect(read('https://a.com/')).rejects.toEqual(fails('unreadable'));
    expect(fetcher).toHaveBeenCalledTimes(6);
  });

  it('cuts an endless page and stops the download', async () => {
    const cancel = vi.fn();
    const endless = new ReadableStream({
      type: 'bytes',
      pull: (controller) => controller.enqueue(new Uint8Array(300).fill(97)),
      cancel,
    });
    const { read } = setup({ 'https://a.com/': () => page(endless) });
    expect((await read('https://a.com/')).text).toBe('a'.repeat(1_000));
    expect(cancel).toHaveBeenCalled();
  });

  it('joins many tiny pieces', async () => {
    let left = 900;
    const drip = new ReadableStream({
      type: 'bytes',
      pull: (controller) => {
        controller.enqueue(new Uint8Array([97]));
        if (--left > 0) return;
        controller.close();
        // Hand-made streams must also answer the read that is still waiting.
        controller.byobRequest?.respond(0);
      },
    });
    const { read } = setup({ 'https://a.com/': () => page(drip) });
    expect((await read('https://a.com/')).text).toBe('a'.repeat(900));
  });

  // Real `fetch` fails the body when its signal stops. This does the same.
  const stuckUntil = (signal: AbortSignal | null | undefined) =>
    new ReadableStream({
      type: 'bytes',
      start: (controller) => {
        signal?.addEventListener('abort', () => controller.error(signal.reason));
      },
    });

  it.each([
    ['its own time limit', () => ({ timeoutMs: 10 })],
    ['the caller', () => ({ signal: AbortSignal.timeout(10) })],
  ])('is stopped by %s in the middle of a page', async (_name, limits) => {
    const read = createSiteReader({
      fetch: async (_url, init) => page(stuckUntil(init?.signal)),
      resolveHost: async () => ['93.184.215.14'],
      ...limits(),
    });
    await expect(read(new URL('https://a.com/'), HTML)).rejects.toMatchObject({
      reason: 'unreadable',
      message: 'The site took too long to answer',
    });
  });

  it('refuses errors, other file types and names that do not exist', async () => {
    const { read } = setup(
      {
        'https://a.com/': () => new Response('no', { status: 403 }),
        'https://b.com/': () => page('%PDF', 'application/pdf'),
      },
      { 'gone.com': [] },
    );
    await expect(read('https://gone.com/')).rejects.toEqual(fails('not-found'));
    for (const url of ['https://a.com/', 'https://b.com/', 'https://c.com/']) {
      await expect(read(url)).rejects.toEqual(fails('unreadable'));
    }
  });

  it('reads older charsets from the header or the page', async () => {
    const cafe = new Uint8Array([99, 97, 102, 0xe9]);
    const meta = new TextEncoder().encode('<meta charset="iso-8859-1">');
    const { read } = setup({
      'https://a.com/': () => page(cafe, 'text/html; charset=ISO-8859-1'),
      'https://b.com/': () => page(new Uint8Array([...meta, ...cafe])),
      'https://c.com/': () => page('café', 'text/html; charset=made-up'),
    });
    for (const url of ['https://a.com/', 'https://b.com/', 'https://c.com/']) {
      expect((await read(url)).text).toMatch(/café$/);
    }
  });
});

describe('DNS lookup', () => {
  const signal = new AbortController().signal;
  const answer = (body: unknown, status = 200) => Response.json(body, { status });

  it('returns IPv4 and IPv6 addresses and skips the CNAME steps', async () => {
    const resolve = createDnsResolver(async (input) => {
      const isV6 = String(input).includes('type=AAAA');
      return answer({
        Status: 0,
        Answer: [
          { type: 5, data: 'cdn.example.net.' },
          isV6 ? { type: 28, data: '2606:4700::1' } : { type: 1, data: '104.16.0.1' },
        ],
      });
    });
    expect(await resolve('example.com', signal)).toEqual(['104.16.0.1', '2606:4700::1']);
  });

  it('returns nothing for a name that does not exist', async () => {
    expect(await createDnsResolver(async () => answer({ Status: 3 }))('x.com', signal)).toEqual([]);
  });

  it('fails when the answer is not certain', async () => {
    const failures = [answer({ Status: 2 }), answer({}, 500), answer({ nonsense: true })];
    for (const failure of failures) {
      const resolve = createDnsResolver(async () => failure.clone());
      await expect(resolve('x.com', signal)).rejects.toThrow();
    }
  });
});
