import { Parser } from 'htmlparser2';
import { type ReadText, SITE_LIMITS } from './read.ts';
import type { LookupTxt } from './resolve.ts';
import { bareHost } from './url.ts';

/** Real pages nest about 30 tags deep. Very deep ones make the parser extremely slow. */
const MAX_DEPTH = 500;
const PARSE_STEP = 16_384;
const META_NAME = 'beat-my-startup';
/** What may stand before or beside our tag. Anything else means that the head has ended. */
const HEAD_TAGS = new Set(['html', 'head', 'meta', 'title', 'link', 'script', 'style', 'base']);
/** Also allowed in the head, but a tag inside them is not part of the page. */
const IGNORED_TAGS = new Set(['noscript', 'template']);
/** Their content is text for the browser, not for people. */
const TEXT_TAGS = new Set(['title', 'script', 'style']);

/** What a site owner has to add. One of the two is enough. */
export const ownershipProof = (site: URL, token: string) => ({
  metaTag: `<meta name="${META_NAME}" content="${token}">`,
  dnsName: `_${META_NAME}.${bareHost(site)}`,
  dnsValue: token,
});

interface OwnershipOptions {
  readText: ReadText;
  lookupTxt: LookupTxt;
  signal: AbortSignal;
}

/** True when the site shows `token`, which must be secret to the person who claims the site. */
export async function provesOwnership(
  site: URL,
  token: string,
  { readText, lookupTxt, signal }: OwnershipOptions,
): Promise<boolean> {
  const inPage = async () => {
    // Without the query: some sites print it into the page, so a stranger could add the tag.
    const start = new URL(site);
    start.search = '';
    const { text } = await readText(start, {
      types: ['text/html'],
      maxBytes: SITE_LIMITS.pageBytes,
      // A redirect through someone else's site could end anywhere.
      sameHost: true,
    });
    return headTokens(text).includes(token);
  };
  const inDns = async () => {
    const { dnsName, dnsValue } = ownershipProof(site, token);
    return (await lookupTxt(dnsName, signal)).some((text) => text.trim() === dnsValue);
  };
  // One way may fail, for example when the site is down, while the other one works.
  const results = await Promise.allSettled([inPage(), inDns()]);
  return results.some((result) => result.status === 'fulfilled' && result.value);
}

/** Only tags in the head count. The body can hold text by visitors, such as comments. */
function headTokens(html: string): string[] {
  const tokens: string[] = [];
  let inHead = true;
  let depth = 0;
  let textTag: string | null = null;
  let ignored: { tag: string; depth: number } | null = null;
  const parser = new Parser({
    onopentag(tag, attributes) {
      depth++;
      if (ignored) {
        if (tag === ignored.tag) ignored.depth++;
        return;
      }
      if (IGNORED_TAGS.has(tag)) {
        ignored = { tag, depth: 1 };
        return;
      }
      if (!HEAD_TAGS.has(tag)) inHead = false;
      textTag = TEXT_TAGS.has(tag) ? tag : null;
      if (inHead && tag === 'meta' && attributes.name?.toLowerCase() === META_NAME) {
        tokens.push(attributes.content?.trim() ?? '');
      }
    },
    ontext(text) {
      if (!ignored && !textTag && text.trim()) inHead = false;
    },
    onclosetag(tag) {
      depth--;
      if (ignored) {
        if (tag === ignored.tag && --ignored.depth === 0) ignored = null;
        return;
      }
      textTag = null;
      if (tag === 'head') inHead = false;
    },
  });
  // The parser skips a </head> that has no <head>, but for a browser the head ends there.
  const hasHead = /<head[\s>]/i.test(html);
  const head = hasHead ? html : (html.split(/<\/head/i, 1)[0] ?? '');
  // In parts, because what comes after the head does not matter.
  for (let i = 0; i < head.length && inHead && depth < MAX_DEPTH; i += PARSE_STEP) {
    parser.write(head.slice(i, i + PARSE_STEP));
  }
  parser.end();
  return tokens;
}
