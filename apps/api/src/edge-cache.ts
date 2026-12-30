import type { Context } from 'hono';
import type { AppEnv } from './context.ts';
import { sha256 } from './hash.ts';
import { logError } from './log.ts';

/** Long enough for a link that spreads, and short enough that new drawing code shows the next day. */
const KEEP_SECONDS = 86_400;

/**
 * Makes something once and then keeps it in Cloudflare's cache near the visitor. `madeFrom` must hold
 * everything it depends on, so that a change always makes a new one. Check first that the visitor may
 * see it. Nobody can open the address used here, because our own Worker answers all of `/api`.
 */
export async function keepAtEdge(
  c: Context<AppEnv>,
  kind: string,
  madeFrom: unknown,
  make: () => Promise<Uint8Array<ArrayBuffer>>,
): Promise<ArrayBuffer | Uint8Array<ArrayBuffer>> {
  // Node, which runs the unit tests, has no such cache.
  const cache = 'caches' in globalThis ? caches.default : null;
  if (!cache) return make();
  const key = new URL(`/api/kept/${kind}/${await sha256(JSON.stringify(madeFrom))}`, c.req.url);
  // The cache only saves work, so a problem with it must not reach the visitor.
  const ignore = (error: unknown) => {
    logError(error);
    return undefined;
  };
  const kept = await cache.match(key).catch(ignore);
  if (kept) return kept.arrayBuffer();
  const made = await make();
  const headers = { 'cache-control': `public, max-age=${KEEP_SECONDS}` };
  await cache.put(key, new Response(made, { headers })).catch(ignore);
  return made;
}
