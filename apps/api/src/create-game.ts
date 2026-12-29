import {
  generateDraft,
  generateMerge,
  MERGE_PROMPT_VERSION,
  PROMPT_VERSION,
  parseSiteUrl,
  readSite,
  SiteError,
  type SiteFacts,
  setOfCategory,
  siteCacheKey,
  toBossConfig,
} from '@bms/ai';
import { LIMITS } from '@bms/core';
import { createDb, type Db, games, siteBosses } from '@bms/db';
import {
  type AiProvider,
  type CreatedGame,
  createGameSchema,
  type GameConfig,
  type GameKind,
  gameConfigSchema,
  type MergeSetId,
} from '@bms/shared';
import { loadAllMergeSets } from '@bms/shared/merge-sets';
import { and, eq, gt } from 'drizzle-orm';
import type { Context } from 'hono';
import { createAiLedger } from './ai-ledger.ts';
import { type AppEnv, fail, readJson } from './context.ts';
import { getOrCreateMaker } from './maker.ts';
import { useLimit, visitorNetwork } from './rate-limit.ts';

/** POST /api/games: turns a website address into a private draft. */
export async function createGame(c: Context<AppEnv>) {
  const db = createDb(c.env.DB);
  const services = c.get('services');
  // Counted first, so that nobody can use us to scan the internet.
  const tries = await useLimit(db, `new-game:${visitorNetwork(c)}`, LIMITS.newGamesPerNetwork);
  if (!tries.allowed) return tooMany(c, tries.retryAfter);

  const body = await readJson(c, createGameSchema);
  if (!body) return fail(c, 400, 'invalid-request', 'Enter a website, such as example.com.');

  try {
    const url = parseSiteUrl(body.url);
    const key = siteCacheKey(url);
    const { kind, category } = body;
    // The same site can have a boss and a merge game, and other pictures in another category.
    const known = kind === 'merge' ? setOfCategory(category) : null;
    const saveAs = kind === 'merge' ? `merge:${known ?? ''}:${key}` : key;
    const version = kind === 'merge' ? MERGE_PROMPT_VERSION : PROMPT_VERSION;
    const saved = await findSaved(db, saveAs, version);
    const source = saved ?? (await readSite(url, services.site.open()));

    // Counted only now, so that a typing mistake does not use up a game.
    const maker = await getOrCreateMaker(c);
    const today = await useLimit(db, `games:${maker.userId ?? maker.makerKeyHash}`, {
      max: LIMITS.freeGamesPerPersonPerDay,
      windowSeconds: 86_400,
    });
    if (!today.allowed) return tooMany(c, today.retryAfter);

    let config: GameConfig;
    if ('version' in source) config = source;
    else {
      const made = await makeGame(db, services.ai, source, kind, known);
      config = made.config;
      // Others get this game too, so keep only good ones: from the AI, about a page we could read.
      if (made.source === 'ai' && source.read) await save(db, saveAs, version, config);
    }
    const slug = createSlug(config.productName);
    const now = new Date();
    await db.insert(games).values({
      id: crypto.randomUUID(),
      slug,
      siteUrl: url.href,
      siteKey: key,
      config,
      ownerId: maker.userId,
      makerKeyHash: maker.makerKeyHash,
      createdAt: now,
      updatedAt: now,
    });
    return c.json({ slug } satisfies CreatedGame, 201);
  } catch (error) {
    if (!(error instanceof SiteError)) throw error;
    return error.reason === 'not-allowed'
      ? fail(c, 400, 'invalid-request', `${error.message}.`)
      : fail(c, 422, 'site-unreachable', 'We could not find this website. Is the address right?');
  }
}

async function findSaved(db: Db, saveAs: string, version: number): Promise<GameConfig | null> {
  const oldest = new Date(Date.now() - LIMITS.savedBossDays * 86_400_000);
  const [saved] = await db
    .select()
    .from(siteBosses)
    .where(
      and(
        eq(siteBosses.siteKey, saveAs),
        eq(siteBosses.promptVersion, version),
        gt(siteBosses.createdAt, oldest),
      ),
    );
  // A game from before a change of the format is made again.
  return gameConfigSchema.safeParse(saved?.config).data ?? null;
}

async function save(db: Db, saveAs: string, promptVersion: number, config: GameConfig) {
  const row = { promptVersion, config, createdAt: new Date() };
  await db
    .insert(siteBosses)
    .values({ siteKey: saveAs, ...row })
    .onConflictDoUpdate({ target: siteBosses.siteKey, set: row });
}

async function makeGame(
  db: Db,
  ai: AiProvider,
  facts: SiteFacts,
  kind: GameKind,
  known: MergeSetId | null,
): Promise<{ config: GameConfig; source: 'ai' | 'fallback' }> {
  const options = { ai, ledger: createAiLedger(db) };
  if (kind === 'merge') {
    return generateMerge(facts, { ...options, known, sets: await loadAllMergeSets() });
  }
  const { draft, source } = await generateDraft(facts, options);
  return { config: toBossConfig(draft, facts), source };
}

/** "Café Taskly" gives something like "cafe-taskly-x7k2m9qd". The end makes it hard to guess. */
export function createSlug(name: string): string {
  const words = name
    .normalize('NFKD')
    .toLowerCase()
    .replace(/\p{M}/gu, '')
    .replace(/[^a-z0-9]+/g, '-')
    .slice(0, 30)
    .replace(/^-|-$/g, '');
  const random = crypto.getRandomValues(new Uint8Array(8));
  // 32 letters, so every byte is equally likely to give each of them. No 0, 1, i or o.
  const end = Array.from(random, (byte) => 'abcdefghjklmnpqrstuvwxyz23456789'[byte % 32]).join('');
  return `${words || 'game'}-${end}`;
}

function tooMany(c: Context, retryAfter: number | null) {
  c.header('retry-after', String(retryAfter ?? 60));
  const hours = Math.ceil((retryAfter ?? 60) / 3_600);
  const when = hours === 1 ? 'an hour' : `${hours} hours`;
  return fail(c, 429, 'rate-limited', `That is enough new games for today. Try again in ${when}.`);
}
