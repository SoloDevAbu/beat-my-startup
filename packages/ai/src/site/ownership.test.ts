import { expect, it } from 'vitest';
import { ownershipProof, provesOwnership } from './ownership.ts';
import { createSiteReader } from './read.ts';
import { createTxtLookup } from './resolve.ts';

const TOKEN = 'a'.repeat(32);
const site = new URL('https://www.taskly.example/app?q=1');
const { metaTag, dnsName } = ownershipProof(site, TOKEN);

interface World {
  html?: string;
  txt?: Record<string, string[]>;
}
const check = ({ html, txt = {} }: World) => {
  const opened: string[] = [];
  const result = provesOwnership(site, TOKEN, {
    readText: async (url) => {
      opened.push(url.href);
      if (html === undefined) throw new Error('down');
      return { url, text: html };
    },
    lookupTxt: async (name) => txt[name] ?? [],
    signal: AbortSignal.timeout(1_000),
  });
  return result.then((ok) => ({ ok, opened }));
};

it.each([
  ['a tag in the head', `<!doctype html><html><head><title>T</title>${metaTag}</head><body>`],
  ['a page without a written head tag', `<title>T</title>${metaTag}<p>Hi`],
  ['a tag after noscript', `<head><noscript><img src="x"></noscript>${metaTag}</head>`],
  ['a tag after a template', `<head><template><p>x</p></template>${metaTag}</head>`],
  ['a tag after much inline CSS', `<head><style>${'a{} '.repeat(60_000)}</style>${metaTag}</head>`],
  ['more than one tag', `<head><meta name="beat-my-startup" content="old">${metaTag}</head>`],
])('accepts %s', async (_name, html) => {
  expect((await check({ html })).ok).toBe(true);
});

it.each([
  ['no tag', '<head></head>'],
  ['the tag of someone else', metaTag.replaceAll('a'.repeat(32), 'b'.repeat(32))],
  ['a tag in the body', `<head></head><body>${metaTag}`],
  ['a tag in a comment by a visitor', `<title>T</title><div>${metaTag}</div>`],
  ['a tag that is only text', `<head><title>${metaTag}</title><!-- ${metaTag} --></head>`],
  ['a tag inside noscript', `<head><noscript>${metaTag}</noscript></head>`],
  ['a tag inside a template', `<head><template>${metaTag}</template></head>`],
  ['a tag after text', `<title>T</title>Words by a visitor ${metaTag}`],
  ['a tag after a head that was never opened', `<title>T</title></head>${metaTag}`],
  ['a tag inside a script', `<head><script>const x = '${metaTag}';</script></head>`],
])('refuses %s', async (_name, html) => {
  expect((await check({ html })).ok).toBe(false);
});

it.each(['', '<head><template>'])(
  'is quick on a page that nests very deep after "%s"',
  async (start) => {
    const started = performance.now();
    expect((await check({ html: `${start}${'<b>'.repeat(300_000)}${metaTag}` })).ok).toBe(false);
    expect(performance.now() - started).toBeLessThan(1_000);
  },
);

it('never opens the query, because some sites print it into the page', async () => {
  expect((await check({ html: metaTag })).opened).toEqual(['https://www.taskly.example/app']);
});

it('follows redirects on the same host only, and never opens a host named in the path', async () => {
  const moves: Record<string, string> = {
    'https://taskly.example/': 'https://www.taskly.example/home',
    'https://shared.example/out': 'https://evil.example/',
    'https://evil.example/': 'https://shared.example/~evil',
  };
  const opened: string[] = [];
  const checkReal = (address: string) =>
    provesOwnership(new URL(address), TOKEN, {
      readText: createSiteReader({
        fetch: async (input) => {
          opened.push(String(input));
          const location = moves[String(input)];
          return location
            ? new Response(null, { status: 302, headers: { location } })
            : new Response(metaTag, { headers: { 'content-type': 'text/html' } });
        },
        resolveHost: async () => ['93.184.215.14'],
      }),
      lookupTxt: async () => [],
      signal: AbortSignal.timeout(1_000),
    });
  expect(await checkReal('https://taskly.example/')).toBe(true);
  expect(await checkReal('https://shared.example/out')).toBe(false);
  opened.length = 0;
  await checkReal('https://shared.example//evil.example/x');
  expect(opened).toEqual(['https://shared.example//evil.example/x']);
});

it('accepts a DNS record while the site is down', async () => {
  expect(dnsName).toBe('_beat-my-startup.taskly.example');
  expect((await check({ txt: { [dnsName]: ['other', TOKEN] } })).ok).toBe(true);
  expect((await check({ txt: { [dnsName]: [`${TOKEN}b`] } })).ok).toBe(false);
  expect((await check({ txt: { 'taskly.example': [TOKEN] } })).ok).toBe(false);
});

it('reads TXT records, and joins long ones', async () => {
  const lookup = createTxtLookup(async (input) => {
    expect(String(input)).toContain('name=_x.example.com&type=TXT');
    const Answer = [
      { type: 5, data: 'alias.example.com.' },
      { type: 16, data: '"abc" "def"' },
      { type: 16, data: 'plain' },
    ];
    return Response.json({ Status: 0, Answer });
  });
  expect(await lookup('_x.example.com', AbortSignal.timeout(1_000))).toEqual(['abcdef', 'plain']);
});
