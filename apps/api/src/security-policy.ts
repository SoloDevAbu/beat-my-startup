/**
 * What a page may load and run: only our own files. So text from a website that slips through as code
 * does nothing. Styles inside a page are allowed, because the small pages of `simple-page.ts` have
 * them. `apps/web/public/_headers` repeats this for the pages that Cloudflare serves without us.
 */
const RULES = [
  "default-src 'self'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "media-src 'self' blob:",
  "object-src 'none'",
  "base-uri 'none'",
  "form-action 'self'",
].join('; ');

export const PAGE_POLICY = `${RULES}; frame-ancestors 'self'`;

/**
 * The sandbox is also in the code that makers copy, but it is repeated here because they can remove it
 * there. It keeps the game from moving the page around it to another address. `allow-same-origin`
 * means our own origin, which the game needs to load its files. It gives no access to the site
 * around the frame.
 */
export const EMBED_POLICY = `sandbox allow-scripts allow-same-origin allow-forms allow-popups allow-popups-to-escape-sandbox allow-downloads; ${RULES}`;
