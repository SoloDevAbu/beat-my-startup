import { gameFeatures, plansOfGame, readEntitlements } from '@bms/core';
import { createDb, games, paymentEvents, prizes } from '@bms/db';
import {
  type Dare,
  dareText,
  gameWords,
  type PublicGame,
  publicGameSchema,
  slugSchema,
} from '@bms/shared';
import { and, eq } from 'drizzle-orm';
import { type Context, Hono } from 'hono';
import { html, raw } from 'hono/html';
import { siteOrigin } from './auth.ts';
import { CARD_SIZE, type CardPlay, drawCard } from './card/card.ts';
import { type AppEnv, fail } from './context.ts';
import { keepAtEdge } from './edge-cache.ts';
import { logError } from './log.ts';
import { gamePreloads } from './preloads.ts';
import { canGivePrize } from './prizes.ts';
import { findLeaderboard, findSharedPlay } from './scores.ts';

/** A published game as anyone may see it. Drafts and hidden games answer null. */
async function findPublicGame(c: Context<AppEnv>, slug: string): Promise<PublicGame | null> {
  return (await findGameAndFeatures(c, slug))?.shown ?? null;
}

/** The same, with what the plan of its maker allows. */
export async function findGameAndFeatures(c: Context<AppEnv>, slugText: string) {
  const slug = slugSchema.safeParse(slugText);
  if (!slug.success) return null;
  const db = createDb(c.env.DB);
  const isLive = and(eq(games.slug, slug.data), eq(games.status, 'published'));
  // One trip to the database, because it can be far away and every player waits for this.
  const [[game], payments, [ownPrize]] = await db.batch([
    db.select().from(games).where(isLive),
    db
      .select({ event: paymentEvents.event })
      .from(paymentEvents)
      .innerJoin(games, eq(games.ownerId, paymentEvents.accountId))
      .where(isLive),
    db
      .select({ label: prizes.label })
      .from(prizes)
      .innerJoin(games, eq(games.id, prizes.gameId))
      .where(isLive),
  ]);
  if (!game) return null;
  const now = Date.now();
  const paid = readEntitlements(
    payments.map(({ event }) => event),
    now,
  );
  const features = gameFeatures(plansOfGame(paid, game.id));
  const prize = (canGivePrize(game, features) && ownPrize) || null;
  const shown = publicGameSchema.parse({
    ...game,
    sponsored: game.sponsoredUntil !== null && game.sponsoredUntil.getTime() > now,
    showBranding: !features.has('no-branding'),
    hasPrize: prize !== null,
    prizeLabel: prize?.label ?? null,
    // Winners are asked for their email because the prize is sent to it.
    collectsEmail: prize !== null,
  });
  return { shown, features };
}

const notFound = (c: Context) => fail(c, 404, 'not-found', 'This game does not exist.');

/** What anyone may read about a game, at /api/games. */
export const publicGames = new Hono<AppEnv>()
  .get('/:slug', async (c) => {
    const game = await findPublicGame(c, c.req.param('slug'));
    return game ? c.json(game) : notFound(c);
  })
  .get('/:slug/leaderboard', async (c) => {
    const game = await findPublicGame(c, c.req.param('slug'));
    if (!game) return notFound(c);
    c.header('cache-control', 'no-store');
    return c.json(await findLeaderboard(createDb(c.env.DB), game.slug));
  })
  // The picture that a shared link shows. `?play=` makes it the score card of one fight.
  .get('/:slug/card.png', async (c) => {
    const slug = c.req.param('slug');
    const [game, play] = await Promise.all([
      findPublicGame(c, slug),
      findSharedPlay(createDb(c.env.DB), slug, c.req.query('play')),
    ]);
    if (!game) return notFound(c);
    c.header('content-type', 'image/png');
    // Short, so that a game that is taken down also disappears here soon.
    c.header('cache-control', 'public, max-age=300');
    if (!game.official) c.header('x-robots-tag', 'noindex');
    const address = `${new URL(siteOrigin(c.env, c.req.url)).host}/g/${game.slug}`;
    // Drawing is the most work that a visitor can ask for, and one link can have many readers.
    const picture = await keepAtEdge(c, 'card', { game, address, play }, () =>
      drawCard(game, address, play),
    );
    return c.body(picture);
  });

/**
 * The page behind a shared link, at /g/:slug. Social networks do not run scripts, so the server
 * fills in the title, the preview and a readable start. The web app then takes over.
 */
export const gamePages = new Hono<AppEnv>()
  // The pictures show the address in capitals, and someone may type it like that.
  .get('/:slug{[a-zA-Z0-9-]*[A-Z][a-zA-Z0-9-]*}', (c) =>
    c.redirect(`/g/${encodeURIComponent(c.req.param('slug').toLowerCase())}`, 301),
  )
  .get('/:slug', async (c) => {
    const slug = c.req.param('slug');
    const shareId = c.req.query('play');
    const [game, play, app] = await Promise.all([
      findPublicGame(c, slug),
      findSharedPlay(createDb(c.env.DB), slug, shareId),
      webApp(c),
    ]);
    if (!game) return missingPage(c);
    const url = new URL(`/g/${game.slug}`, siteOrigin(c.env, c.req.url));
    const head = await gameHead(game, url, play && shareId ? { ...play, shareId } : null);
    const page = fillPage(app, [head, gamePreloads(app, game)], await gameStart(game, play));
    c.header('cache-control', 'no-cache');
    if (!game.official) c.header('x-robots-tag', 'noindex');
    return c.html(page);
  })
  .get('/:slug/', (c) => c.redirect(`/g/${encodeURIComponent(c.req.param('slug'))}`, 301))
  .get('*', (c) => missingPage(c))
  // The web app still loads, and shows its own message when it cannot get the game either.
  .onError(showAppAfterError);

/** A visitor of a page should see the web app with its own error message, not JSON. */
export async function showAppAfterError(error: Error, c: Context<AppEnv>) {
  logError(error);
  c.header('x-robots-tag', 'noindex');
  return c.html(await webApp(c), 500);
}

export async function webApp(c: Context<AppEnv>): Promise<string> {
  const response = await c.env.ASSETS.fetch(new URL('/', c.req.url));
  if (!response.ok) throw new Error(`The web app is missing: status ${response.status}`);
  return response.text();
}

async function missingPage(c: Context<AppEnv>) {
  const head = await html`<title>No game here | Beat My Startup</title>`;
  c.header('x-robots-tag', 'noindex');
  return c.html(fillPage(await webApp(c), [head], ''), 404);
}

function gameHead(game: PublicGame, page: URL, play: (CardPlay & { shareId: string }) | null) {
  const { config, revision, official, slug } = game;
  const words = gameWords(config);
  const title = play
    ? `${play.playerName ?? 'Someone'} scored ${play.score.toLocaleString('en-US')} ${words.where}`
    : words.question;
  const about = official ? config.productName : `${config.productName} (unofficial)`;
  const description = play
    ? `Can you do better? ${words.about} about ${about}.`
    : `${config.introLine} ${words.about} about ${about}.`;
  const image = new URL(`/api/games/${slug}/card.png`, page);
  // The revision makes social networks load a new picture after an edit.
  image.searchParams.set('v', String(revision));
  // So does the label, when a sponsored week starts or ends.
  if (game.sponsored) image.searchParams.set('sponsored', '1');
  // Social networks read `og:url` again instead of the link they got, so it must name the fight.
  const shared = new URL(page);
  for (const link of play ? [image, shared] : [])
    link.searchParams.set('play', play?.shareId ?? '');
  const alt = play
    ? `Score card: ${play.score.toLocaleString('en-US')} points ${words.where}`
    : words.picture;
  return html`<title>${title} | Beat My Startup</title>
    <meta name="description" content="${description}" />
    ${official ? '' : html`<meta name="robots" content="noindex" />`}
    <link rel="canonical" href="${page.href}" />
    <meta property="og:type" content="website" />
    <meta property="og:site_name" content="Beat My Startup" />
    <meta property="og:url" content="${shared.href}" />
    <meta property="og:title" content="${title}" />
    <meta property="og:description" content="${description}" />
    <meta property="og:image" content="${image.href}" />
    <meta property="og:image:type" content="image/png" />
    <meta property="og:image:width" content="${CARD_SIZE.width}" />
    <meta property="og:image:height" content="${CARD_SIZE.height}" />
    <meta property="og:image:alt" content="${alt}" />
    <meta name="twitter:card" content="summary_large_image" />`;
}

/** Shown until the web app has loaded. The app reads the game from here instead of fetching it. */
export function gameStart(game: PublicGame, play?: CardPlay) {
  const { config, official, sponsored } = game;
  const words = gameWords(config);
  // Without "<" the text cannot close the script element.
  const json = (data: unknown) => raw(JSON.stringify(data).replaceAll('<', '\\u003c'));
  const dare: Dare | undefined = play && {
    slug: game.slug,
    name: play.playerName,
    score: play.score,
  };
  return html`<main class="page">
      ${official ? '' : html`<p class="tag">Unofficial</p>`}
      ${sponsored ? html`<p class="tag">Sponsored</p>` : ''}
      <h1>${words.name}</h1>
      <p>${words.subtitle}</p>
      <blockquote>“${config.introLine}”</blockquote>
      ${dare ? html`<p>${dareText(dare)}</p>` : ''}
    </main>
    <script type="application/json" id="game-data">${json(game)}</script>
    ${dare ? html`<script type="application/json" id="dare-data">${json(dare)}</script>` : ''}`;
}

/** `apps/web/index.html` marks the two places. */
export function fillPage(page: string, heads: unknown[], body: unknown): string {
  const parts = /^(.*)<!--head-->.*<!--\/head-->(.*)<!--app-->(.*)$/s.exec(page);
  if (!parts) throw new Error('The web app has no marks for the server to fill');
  const [, start, middle, end] = parts;
  return `${start}${heads.join('')}${middle}${body}${end}`;
}
