import { describe, expect, it, vi } from 'vitest';
import { readSite } from './facts.ts';
import { createSiteReader } from './read.ts';
import { parseSiteUrl } from './url.ts';

function setup(files: Record<string, [type: string, body: string]>) {
  const fetcher = vi.fn(async (input: string | URL | Request) => {
    const file = files[String(input)];
    if (!file) return new Response('no', { status: 403 });
    return new Response(file[1], { headers: { 'content-type': file[0] } });
  });
  const resolveHost = async (host: string) => (host === 'gone.com' ? [] : ['93.184.215.14']);
  const read = (url: string) =>
    readSite(parseSiteUrl(url), createSiteReader({ fetch: fetcher as typeof fetch, resolveHost }));
  return { read, fetcher };
}

describe('readSite', () => {
  it('takes brand colors from the site’s own stylesheet, not from other sites', async () => {
    const { read, fetcher } = setup({
      'https://taskly.com/': [
        'text/html',
        `<title>Taskly | To-dos</title><link rel=stylesheet href=//fonts.net/f.css>
         <link rel=stylesheet href=/main.css><link rel=stylesheet href=/missing.css>`,
      ],
      'https://taskly.com/main.css': ['text/css', ':root{--primary:#e4572e}'],
    });
    expect(await read('taskly.com')).toMatchObject({
      key: 'taskly.com',
      productName: 'Taskly',
      palette: { primary: '#e4572e' },
      read: true,
    });
    expect(fetcher).not.toHaveBeenCalledWith('https://fonts.net/f.css', expect.anything());
  });

  it('still gives a name and stable colors when the site refuses robots', async () => {
    const facts = await setup({}).read('https://www.my-tool.co.uk/pricing');
    expect(facts).toMatchObject({ productName: 'My Tool', read: false, text: '' });
    expect(await setup({}).read('https://my-tool.co.uk/pricing')).toEqual(facts);
  });

  it('finds the main stylesheet among repeated, print and relative ones', async () => {
    const { read } = setup({
      'https://a.com/': [
        'text/html',
        `<base href="/app/"><link rel=stylesheet href=print.css media=print>
         <link rel=stylesheet href=a.css><link rel=stylesheet href=a.css>
         <link rel=stylesheet href=main.css>`,
      ],
      'https://a.com/app/main.css': ['text/css', ':root{--primary:#e4572e}'],
    });
    expect((await read('a.com')).palette.primary).toBe('#e4572e');
  });

  it('never opens a private stylesheet address', async () => {
    const links = ['http://127.0.0.1/a.css', 'http://localhost/a.css', 'file:///a.css'];
    const { read, fetcher } = setup({
      'https://a.com/': ['text/html', links.map((l) => `<link rel=stylesheet href=${l}>`).join('')],
    });
    expect((await read('a.com')).read).toBe(true);
    expect(fetcher).toHaveBeenCalledTimes(1);
  });

  it('does not blame the site when the visitor leaves', async () => {
    const signal = AbortSignal.abort();
    const read = createSiteReader({
      fetch: setup({}).fetcher as typeof fetch,
      resolveHost: async () => ['93.184.215.14'],
      signal,
    });
    const result = readSite(parseSiteUrl('a.com'), read, signal);
    await expect(result).rejects.toMatchObject({ name: 'AbortError' });
  });

  it('fails for a website that does not exist', async () => {
    await expect(setup({}).read('gone.com')).rejects.toMatchObject({ reason: 'not-found' });
  });

  it.each([
    ['<title>To-dos for teams - Acme Boards</title>', 'acmeboards.com', 'Acme Boards'],
    ['<title>Linearly: fast issues</title>', 'linearly.app', 'Linearly'],
    ['<title>Taskly | To-dos</title>', 'taskly.vercel.app', 'Taskly'],
    ['<title>Linear – Plan and build</title>', 'getlinear.com', 'Linear'],
    ['<title>Cal.com | Scheduling</title>', 'cal.com', 'Cal.com'],
    ['<title>The - Verge</title>', 'theverge.com', 'Verge'],
    ['<title>München | Stadt</title>', 'münchen.de', 'München'],
    ['', 'my-tool.github.io', 'My Tool'],
    ['<title>Welcome home</title>', 'app.quillpen.io', 'Quillpen'],
    ['<meta property="og:site_name" content="Quill &amp; Pen">', 'quillpen.io', 'Quill & Pen'],
    ['<meta property="og:site_name" content="&#8203;">', 'quillpen.io', 'Quillpen'],
  ])('names the product from %s', async (html, host, name) => {
    const facts = await setup({ [parseSiteUrl(host).href]: ['text/html', html] }).read(host);
    expect(facts.productName).toBe(name);
  });
});
