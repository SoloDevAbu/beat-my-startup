import { type Db, games } from '@bms/db';
import { and, eq, isNull } from 'drizzle-orm';
import type { Context } from 'hono';
import { getCookie, setCookie } from 'hono/cookie';
import { parse } from 'hono/utils/cookie';
import { getSession } from './auth.ts';
import type { AppEnv } from './context.ts';
import { sha256 } from './hash.ts';

const COOKIE = 'bms_maker';
/** A draft without an account lives as long as the cookie that opens it. */
export const COOKIE_DAYS = 30;
const KEY = /^[0-9a-f]{64}$/;

/** Who is asking: an account, a browser that made games before signing in, or both. */
export interface Maker {
  userId: string | null;
  makerKeyHash: string | null;
}

const hashKey = async (key: string | undefined) => (key && KEY.test(key) ? sha256(key) : null);

export async function getMaker(c: Context<AppEnv>): Promise<Maker> {
  const session = await getSession(c);
  return {
    userId: session?.user.id ?? null,
    makerKeyHash: await hashKey(getCookie(c, COOKIE)),
  };
}

/** Use this when a game is created. It gives the browser a key, so that it can come back later. */
export async function getOrCreateMaker(
  c: Context<AppEnv>,
): Promise<Maker & { makerKeyHash: string }> {
  const maker = await getMaker(c);
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  const newKey = Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
  const key = (maker.makerKeyHash && getCookie(c, COOKIE)) || newKey;
  // Also set when it exists, so that the newest draft gets the full time.
  setCookie(c, COOKIE, key, {
    path: '/',
    httpOnly: true,
    sameSite: 'Lax',
    secure: new URL(c.req.url).protocol === 'https:',
    maxAge: COOKIE_DAYS * 86_400,
  });
  return { ...maker, makerKeyHash: await sha256(key) };
}

/** Once a game has an owner, only that account counts and the cookie no longer opens it. */
export function ownsGame(
  maker: Maker,
  game: { ownerId: string | null; makerKeyHash: string | null },
): boolean {
  if (game.ownerId !== null) return game.ownerId === maker.userId;
  return game.makerKeyHash !== null && game.makerKeyHash === maker.makerKeyHash;
}

/** Moves the games that this browser made before signing in to the account. */
export async function claimDrafts(db: Db, userId: string, headers: Headers | null) {
  const hash = await hashKey(parse(headers?.get('cookie') ?? '', COOKIE)[COOKIE]);
  if (!hash) return;
  await db
    .update(games)
    .set({ ownerId: userId })
    .where(and(eq(games.makerKeyHash, hash), isNull(games.ownerId)));
}
