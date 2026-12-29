import { type Palette, TEXT_LIMITS } from '@bms/shared';
import { buildPalette } from './color.ts';
import { countCssColors, extractPage, type PageFacts, rankColors, tidy } from './extract.ts';
import { createSiteReader, type ReadText, SITE_LIMITS, type SiteReaderOptions } from './read.ts';
import { SiteError, siteCacheKey } from './url.ts';

/** Everything the boss maker knows about a site. All text is untrusted. */
export interface SiteFacts {
  /** The site's address in short form, also used to make the same choices every time. */
  key: string;
  productName: string;
  title: string;
  description: string;
  headings: string[];
  text: string;
  palette: Palette;
  /** False when the site exists but did not let us read it, so we only know its name. */
  read: boolean;
}

const MAX_STYLESHEETS = 2;
const HTML_TYPES = ['text/html', 'application/xhtml+xml'];

/**
 * Reads a public website. Throws `SiteError` when the address is not allowed or does not exist.
 * Many real sites refuse robots, so those still get facts, made from the domain name alone.
 */
export async function readSite(url: URL, options: SiteReaderOptions): Promise<SiteFacts> {
  const read = createSiteReader(options);
  try {
    const page = await read(url, { types: HTML_TYPES, maxBytes: SITE_LIMITS.pageBytes });
    const facts = extractPage(page.text);
    await addStylesheetColors(facts, page.url, read);
    return toFacts(url, facts);
  } catch (error) {
    // The visitor left. The site did nothing wrong.
    options.signal?.throwIfAborted();
    if (error instanceof SiteError && error.reason === 'unreadable') return toFacts(url, null);
    throw error;
  }
}

function toFacts(url: URL, page: PageFacts | null): SiteFacts {
  const key = siteCacheKey(url);
  return {
    key,
    productName: findProductName(url, page),
    title: page?.title ?? '',
    description: page?.description ?? '',
    headings: page?.headings ?? [],
    text: page?.text ?? '',
    palette: buildPalette(page ? rankColors(page.colors) : [], siteHash(key, 'color')),
    read: page !== null,
  };
}

/** Most sites keep their colors in a separate file. Failing to read one is not a problem. */
async function addStylesheetColors(facts: PageFacts, page: URL, read: ReadText) {
  const base = URL.parse(facts.baseHref, page) ?? page;
  const hrefs = new Set(facts.stylesheets.flatMap((href) => URL.parse(href, base)?.href ?? []));
  const urls = [...hrefs].map((href) => new URL(href));
  // Files from other sites are mostly fonts and icons, but a site's own CDN is common too.
  const own = urls.filter((url) => url.hostname === page.hostname);
  const chosen = (own.length > 0 ? own : urls).slice(0, MAX_STYLESHEETS);
  const files = await Promise.allSettled(
    chosen.map((url) => read(url, { types: ['text/css'], maxBytes: SITE_LIMITS.stylesheetBytes })),
  );
  for (const file of files) {
    if (file.status === 'fulfilled') countCssColors(file.value.text, facts.colors);
  }
}

/** On these, the product's name is the part in front: "taskly.vercel.app". */
const HOSTING_DOMAINS = [
  'vercel.app',
  'netlify.app',
  'pages.dev',
  'workers.dev',
  'github.io',
  'gitlab.io',
  'web.app',
  'firebaseapp.com',
  'herokuapp.com',
  'onrender.com',
  'fly.dev',
  'up.railway.app',
  'lovable.app',
  'replit.app',
  'bolt.host',
  'framer.website',
  'framer.app',
  'webflow.io',
  'carrd.co',
  'notion.site',
  'bubbleapps.io',
  'myshopify.com',
  'wixsite.com',
  'wordpress.com',
  'substack.com',
  'gumroad.com',
  'itch.io',
];

/** "app.my-tool.co.uk" gives "my-tool". Good enough without a full list of domain endings. */
function domainWord(url: URL): string {
  const host = url.hostname.replace(/\.$/, '');
  const hosting = HOSTING_DOMAINS.find((domain) => host.endsWith(`.${domain}`));
  if (hosting)
    return (
      host
        .slice(0, -hosting.length - 1)
        .split('.')
        .at(-1) ?? host
    );
  const labels = host.split('.');
  labels.pop();
  if (labels.length > 1 && /^(com?|org?|net?|gov?|ac|edu)$/.test(labels.at(-1) ?? '')) labels.pop();
  return labels.at(-1) ?? host;
}

function findProductName(url: URL, page: PageFacts | null): string {
  const word = domainWord(url);
  // Splitting "é" into "e" and an accent lets "Café" match "cafe.com".
  const squash = (text: string) =>
    text
      .normalize('NFKD')
      .toLowerCase()
      .replace(/[^\p{L}\p{N}]/gu, '');
  const target = squash(word);
  // "Taskly | To-do lists for teams": the part that looks like the domain is the name.
  const parts = (page?.title ?? '').split(/\s+[|\-–—·•:]\s+|:\s+|\s*\|\s*/).filter(Boolean);
  const scored = parts.map((part) => ({ part, score: likeness(squash(part), target) }));
  const best = scored.sort((a, b) => b.score - a.score)[0];
  const fromDomain = word
    .split('-')
    .map((piece) => piece.charAt(0).toUpperCase() + piece.slice(1))
    .join(' ');
  // Domains with special letters look like "xn--mnchen-3ya", so any title is better.
  const fromTitle = best && (best.score >= 0.5 || word.startsWith('xn--')) ? best.part : '';
  return tidy(page?.siteName || fromTitle || fromDomain, TEXT_LIMITS.productName);
}

/** 1 when the texts are equal, less when only a part matches, 0 when neither holds the other. */
function likeness(a: string, b: string): number {
  if (!a || !b || !(a.includes(b) || b.includes(a))) return 0;
  return Math.min(a.length, b.length) / Math.max(a.length, b.length);
}

/** "example.com/pricing" gives "example.com". */
export function siteDomain(key: string): string {
  return key.split(/[/?]/, 1)[0] ?? key;
}

/** FNV-1a. A number from 0 to 2^32 - 1 that is always the same for one site and `purpose`. */
export function siteHash(key: string, purpose: string): number {
  let hash = 0x811c9dc5;
  for (const char of `${purpose}:${key}`) {
    hash = Math.imul(hash ^ (char.codePointAt(0) ?? 0), 0x01000193);
  }
  // The last bits of FNV-1a are weak, and callers use them to choose.
  return (hash ^ (hash >>> 15)) >>> 0;
}
