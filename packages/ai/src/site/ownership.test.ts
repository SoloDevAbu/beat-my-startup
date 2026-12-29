import { expect, it } from 'vitest';
import { ownershipProof, provesOwnership } from './ownership.ts';
import { createTxtLookup } from './resolve.ts';

const TOKEN = 'a'.repeat(32);
const site = new URL('https://www.taskly.example/app?q=1');
const { metaTag, dnsName } = ownershipProof(site, TOKEN);

interface World {
  html?: string;
  finalUrl?: string;
  txt?: Record<string, string[]>;
}
const check = ({ html, finalUrl, txt = {} }: World) => {
  const opened: string[] = [];
  const result = provesOwnership(site, TOKEN, {
    readText: async (url) => {
      opened.push(url.href);
      if (html === undefined) throw new Error('down');
      return { url: new URL(finalUrl ?? url), text: html };
    },
    lookupTxt: async (name) => txt[name] ?? [],
    signal: AbortSignal.timeout(1_000),
  });
  return result.then((ok) => ({ ok, opened }));
};

it.each([
  ['a tag in the head', `<!doctype html><html><head><title>T</title>${metaTag}</head><body>`],
  ['a page without a written head tag', `<title>T</title>${metaTag}<p>Hi`],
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
  ['a tag inside a script', `<head><script>const x = '${metaTag}';</script></head>`],
])('refuses %s', async (_name, html) => {
  expect((await check({ html })).ok).toBe(false);
});

it('never opens the query, because some sites print it into the page', async () => {
  expect((await check({ html: metaTag })).opened).toEqual(['https://www.taskly.example/app']);
});

it('refuses a redirect to another site, but not to its own bare name', async () => {
  expect((await check({ html: metaTag, finalUrl: 'https://evil.example/' })).ok).toBe(false);
  expect((await check({ html: metaTag, finalUrl: 'https://taskly.example/' })).ok).toBe(true);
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
