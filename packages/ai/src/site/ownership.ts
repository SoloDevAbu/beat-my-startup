import { Parser } from 'htmlparser2';
import type { ReadText } from './read.ts';
import type { LookupTxt } from './resolve.ts';

const META_NAME = 'beat-my-startup';
const PAGE_BYTES = 200_000;
/** What may stand before or beside our tag. Anything else means that the head has ended. */
const HEAD_TAGS = new Set(['html', 'head', 'meta', 'title', 'link', 'script', 'style', 'base']);

/** What a site owner has to add. One of the two is enough. */
export const ownershipProof = (site: URL, token: string) => ({
  metaTag: `<meta name="${META_NAME}" content="${token}">`,
  dnsName: `_${META_NAME}.${bareHost(site)}`,
  dnsValue: token,
});

const bareHost = (url: URL) => url.hostname.replace(/\.$/, '').replace(/^www\./, '');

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
    const start = new URL(site.pathname, site.origin);
    const page = await readText(start, { types: ['text/html'], maxBytes: PAGE_BYTES });
    // A redirect to someone else's site proves nothing about this one.
    return bareHost(page.url) === bareHost(site) && headTokens(page.text).includes(token);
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
  const parser = new Parser({
    onopentag(tag, attributes) {
      if (!HEAD_TAGS.has(tag)) inHead = false;
      if (inHead && tag === 'meta' && attributes.name?.toLowerCase() === META_NAME) {
        tokens.push(attributes.content?.trim() ?? '');
      }
    },
    onclosetag(tag) {
      if (tag === 'head') inHead = false;
    },
  });
  parser.end(html);
  return tokens;
}
