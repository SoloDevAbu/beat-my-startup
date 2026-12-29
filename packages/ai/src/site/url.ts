import ipaddr from 'ipaddr.js';

export type SiteErrorReason =
  /** The address is not one we are willing to open. */
  | 'not-allowed'
  /** There is no website with this name. */
  | 'not-found'
  /** The name exists, but no page came back. Many sites refuse robots. */
  | 'unreadable';

export class SiteError extends Error {
  override name = 'SiteError';
  readonly reason: SiteErrorReason;

  constructor(reason: SiteErrorReason, message: string) {
    super(message);
    this.reason = reason;
  }
}

const MAX_URL_LENGTH = 2_048;

const TRACKING_PARAM = /^(utm_.*|ref|ref_src|fbclid|gclid|msclkid|igshid|mc_cid|mc_eid)$/i;

/** Names that only mean something inside a private network. */
const PRIVATE_SUFFIXES = [
  'localhost',
  'local',
  'localdomain',
  'internal',
  'intranet',
  'private',
  'corp',
  'home',
  'lan',
  'home.arpa',
  'onion',
];

/**
 * Checks one address before it is opened. Run it on every redirect too. It cannot see where a name
 * points, so `isPublicIp` must also be checked for each address the name resolves to.
 */
export function assertAllowedUrl(url: URL): void {
  if (url.href.length > MAX_URL_LENGTH) throw notAllowed('The address is too long');
  if (url.protocol !== 'https:' && url.protocol !== 'http:') {
    throw notAllowed('Only http and https addresses work');
  }
  if (url.username || url.password) throw notAllowed('The address contains a login');
  // URL drops the port when it is the normal one for the protocol.
  if (url.port) throw notAllowed('The address uses an unusual port');

  // One trailing dot is legal and means the same name.
  const host = url.hostname.replace(/\.$/, '');
  // URL has already turned forms like 0x7f.1 and 2130706433 into normal IPv4.
  if (host.startsWith('[') || ipaddr.isValid(host))
    throw notAllowed('Use a domain name, not an IP');
  if (!host.includes('.') || host.includes('..') || host.endsWith('.'))
    throw notAllowed('The address is not a public website');
  if (PRIVATE_SUFFIXES.some((suffix) => host === suffix || host.endsWith(`.${suffix}`))) {
    throw notAllowed('The address is not a public website');
  }
}

/** Reads what a person typed, for example "example.com". Throws `SiteError`. */
export function parseSiteUrl(input: string): URL {
  const text = input.trim();
  // "example.com:8080" also looks like it has a scheme, so only accept one followed by "//".
  const withScheme = /^[a-z][a-z0-9+.-]*:\/\//i.test(text) ? text : `https://${text}`;
  let url: URL;
  try {
    url = new URL(withScheme);
  } catch {
    throw notAllowed('This is not a website address');
  }
  assertAllowedUrl(url);
  url.hash = '';
  // Removed before the page is opened, not only from the key. Some sites show these values or
  // redirect to them, so one visitor could choose what the next one gets for the same site.
  for (const name of [...url.searchParams.keys()]) {
    if (TRACKING_PARAM.test(name)) url.searchParams.delete(name);
  }
  return url;
}

/** True only for ordinary internet addresses. Anything reserved or unknown is refused. */
export function isPublicIp(address: string): boolean {
  if (!ipaddr.isValid(address)) return false;
  // `process` unwraps IPv4 hidden inside IPv6, such as ::ffff:127.0.0.1.
  const ip = ipaddr.process(address);
  if (ip.range() !== 'unicast') return false;
  // The library calls unassigned IPv6 space "unicast" too. Only 2000::/3 is in public use.
  return ip.kind() === 'ipv4' || (ip.toByteArray()[0] ?? 0) >> 5 === 1;
}

/** The host without "www." and without the trailing dot that some addresses have. */
export const bareHost = (url: URL) => url.hostname.replace(/\.$/, '').replace(/^www\./, '');

/**
 * For addresses from `parseSiteUrl`. Two addresses with the same key show the same page, so they can
 * share one saved boss.
 */
export function siteCacheKey(url: URL): string {
  const host = bareHost(url);
  let path = url.pathname;
  while (path.endsWith('/')) path = path.slice(0, -1);
  const params = new URLSearchParams(url.searchParams);
  params.sort();
  const query = params.toString();
  return `${host}${path}${query ? `?${query}` : ''}`;
}

function notAllowed(message: string) {
  return new SiteError('not-allowed', message);
}
