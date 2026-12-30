import {
  type AdminGames,
  type AdminRemovals,
  adminGamesSchema,
  adminRemovalsSchema,
  apiErrorSchema,
  type Billing,
  billingSchema,
  type Checkout,
  type ClaimPrize,
  type CreatedGame,
  type CreateGame,
  type CreateRemoval,
  createdGameSchema,
  type Dare,
  type DomainProof,
  dareSchema,
  domainProofSchema,
  type ErrorCode,
  type GameStats,
  gameStatsSchema,
  type Leaderboard,
  leaderboardSchema,
  type Me,
  type MyGame,
  type MyGames,
  type MyPrize,
  meSchema,
  myGameSchema,
  myGamesSchema,
  myPrizeSchema,
  type NamePlay,
  type PlayReceipt,
  type PlaySession,
  type Prize,
  type PublicGame,
  paymentPageSchema,
  playReceiptSchema,
  playSessionSchema,
  publicGameSchema,
  type SubmitPlay,
  type UnlockedPrize,
  type UpdateGame,
  unlockedPrizeSchema,
  type Weekly,
  weeklySchema,
} from '@bms/shared';

/** An error whose message can be shown to people. */
export class ApiRequestError extends Error {
  override name = 'ApiRequestError';
  readonly code: ErrorCode;

  constructor(code: ErrorCode, message: string) {
    super(message);
    this.code = code;
  }
}

/** Text for any failure. Errors we did not write ourselves are too technical to show. */
export const messageOf = (error: unknown) =>
  error instanceof ApiRequestError ? error.message : 'Something went wrong. Please try again.';

async function request(path: string, init?: RequestInit): Promise<unknown> {
  const response = await fetch(path, init);
  const body: unknown = await response.json().catch(() => null);
  if (response.ok) return body;
  const parsed = apiErrorSchema.safeParse(body);
  if (parsed.success) throw new ApiRequestError(parsed.data.error.code, parsed.data.error.message);
  // The login library has its own error format, so give the one case people can hit.
  if (response.status === 429) {
    throw new ApiRequestError('rate-limited', 'Too many tries. Please wait a while and try again.');
  }
  throw new Error(`Status ${response.status}`);
}

const send = (path: string, body: unknown, method = 'POST') =>
  request(path, {
    method,
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });

/** The game that the server put in the page. Read here, because React replaces that part. */
let pageGame = publicGameSchema.safeParse(pageData('game-data')).data;
export const pageGameFor = (slug: string): PublicGame | undefined =>
  pageGame?.slug === slug ? pageGame : undefined;
/** After its first use, so that a player who comes back after an edit gets the new game. */
export const forgetPageGame = () => {
  pageGame = undefined;
};

/** The friend's fight, when the player came from a shared link. */
const pageDare = dareSchema.safeParse(pageData('dare-data')).data;
export const dareFor = (slug: string): Dare | undefined =>
  pageDare?.slug === slug ? pageDare : undefined;

function pageData(id: string): unknown {
  return JSON.parse(document.getElementById(id)?.textContent ?? 'null');
}

export const fetchGame = async (slug: string, signal: AbortSignal): Promise<PublicGame> =>
  publicGameSchema.parse(await request(`/api/games/${encodeURIComponent(slug)}`, { signal }));

export const fetchMe = async (signal: AbortSignal): Promise<Me> =>
  meSchema.parse(await request('/api/me', { signal }));

export const sendLoginLink = (email: string, next: string) =>
  send('/api/auth/sign-in/magic-link', { email, callbackURL: next });

/** Returns the Google address to open. */
export async function startGoogleLogin(next: string): Promise<string> {
  const body = await send('/api/auth/sign-in/social', {
    provider: 'google',
    callbackURL: next,
    errorCallbackURL: '/login',
  });
  const url = (body as { url?: unknown } | null)?.url;
  if (typeof url !== 'string') throw new Error('Google sign-in returned no address');
  return url;
}

export const signOut = () => send('/api/auth/sign-out', {});
export const deleteAccount = () => send('/api/my/account', {}, 'DELETE');

const myGame = (slug: string) => `/api/my/games/${encodeURIComponent(slug)}`;

export const fetchMyGames = async (signal: AbortSignal): Promise<MyGames> =>
  myGamesSchema.parse(await request('/api/my/games', { signal }));

export const fetchMyGame = async (slug: string, signal: AbortSignal): Promise<MyGame> =>
  myGameSchema.parse(await request(myGame(slug), { signal }));

export const saveMyGame = async (slug: string, update: UpdateGame): Promise<MyGame> =>
  myGameSchema.parse(await send(myGame(slug), update, 'PUT'));

export const setPublished = async (slug: string, published: boolean): Promise<MyGame> =>
  myGameSchema.parse(await send(`${myGame(slug)}/${published ? 'publish' : 'unpublish'}`, {}));

export const fetchStats = async (slug: string, signal: AbortSignal): Promise<GameStats> =>
  gameStatsSchema.parse(await request(`${myGame(slug)}/stats`, { signal }));

export const deleteMyGame = (slug: string) => send(myGame(slug), {}, 'DELETE');

/** Reads the website and makes a boss. This can take up to 20 seconds. */
export const createGame = async (game: CreateGame): Promise<CreatedGame> =>
  createdGameSchema.parse(await send('/api/games', game));
export const fetchBilling = async (signal: AbortSignal): Promise<Billing> =>
  billingSchema.parse(await request('/api/my/billing', { signal }));

/** Opens the page of the payment service. */
export async function openCheckout(checkout: Checkout): Promise<void> {
  const body = await send('/api/my/billing/checkout', checkout);
  window.location.assign(paymentPageSchema.parse(body).url);
}

/** Opens the page where a subscription is canceled or its card is changed. */
export async function openPortal(): Promise<void> {
  const body = await send('/api/my/billing/portal', {});
  window.location.assign(paymentPageSchema.parse(body).url);
}
export const fetchDomainProof = async (slug: string, signal: AbortSignal): Promise<DomainProof> =>
  domainProofSchema.parse(await request(`${myGame(slug)}/domain`, { signal }));

export const checkDomain = async (slug: string): Promise<DomainProof> =>
  domainProofSchema.parse(await send(`${myGame(slug)}/domain`, {}));

const publicGame = (slug: string) => `/api/games/${encodeURIComponent(slug)}`;

export const createSession = async (slug: string, revision: number): Promise<PlaySession> =>
  playSessionSchema.parse(await send(`${publicGame(slug)}/sessions`, { revision }));

export const submitPlay = async (play: SubmitPlay): Promise<PlayReceipt> =>
  playReceiptSchema.parse(
    await request('/api/plays', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(play),
      // A lost connection can hang for minutes. Sending again is safe.
      signal: AbortSignal.timeout(10_000),
    }),
  );

export const namePlay = (play: NamePlay) => send('/api/plays/name', play);

export const fetchLeaderboard = async (slug: string, signal: AbortSignal): Promise<Leaderboard> =>
  leaderboardSchema.parse(await request(`${publicGame(slug)}/leaderboard`, { signal }));

/** Only counts for the stats of the maker, so a failure does not matter to the player. */
export const countShare = (slug: string) =>
  send(`${publicGame(slug)}/shares`, {}).catch(() => undefined);

/** The score card of one fight, as a file that a share menu accepts. */
export async function fetchScoreCard(slug: string, shareId: string, name: string): Promise<File> {
  // The server ignores `name`. It makes the browser load a new picture once the name is on it.
  const query = new URLSearchParams({ play: shareId, name });
  const response = await fetch(`${publicGame(slug)}/card.png?${query}`);
  if (!response.ok) throw new Error(`Status ${response.status}`);
  return new File([await response.blob()], 'score-card.png', { type: 'image/png' });
}
export const askForRemoval = (request: CreateRemoval) => send('/api/removals', request);

export const fetchAdminGames = async (q: string, signal: AbortSignal): Promise<AdminGames> =>
  adminGamesSchema.parse(
    await request(`/api/admin/games?${new URLSearchParams({ q })}`, { signal }),
  );

export const fetchRemovals = async (signal: AbortSignal): Promise<AdminRemovals> =>
  adminRemovalsSchema.parse(await request('/api/admin/removals', { signal }));

export const setHidden = (slug: string, hidden: boolean) =>
  send(`/api/admin/games/${encodeURIComponent(slug)}/${hidden ? 'hide' : 'restore'}`, {});

export const setSponsored = (slug: string, sponsored: boolean) =>
  send(`/api/admin/games/${encodeURIComponent(slug)}/${sponsored ? 'sponsor' : 'end-sponsor'}`, {});

export const closeRemoval = (id: string) =>
  send(`/api/admin/removals/${encodeURIComponent(id)}/close`, {});

export const fetchMyPrize = async (slug: string, signal: AbortSignal): Promise<MyPrize> =>
  myPrizeSchema.parse(await request(`${myGame(slug)}/prize`, { signal }));

export const saveMyPrize = async (slug: string, prize: Prize): Promise<MyPrize> =>
  myPrizeSchema.parse(await send(`${myGame(slug)}/prize`, prize, 'PUT'));

export const removeMyPrize = async (slug: string): Promise<MyPrize> =>
  myPrizeSchema.parse(await send(`${myGame(slug)}/prize`, {}, 'DELETE'));

export const emailListUrl = (slug: string) => `${myGame(slug)}/emails.csv`;

export const claimPrize = (claim: ClaimPrize) => send('/api/prizes/claims', claim);

export const unlockPrize = async (token: string): Promise<UnlockedPrize> =>
  unlockedPrizeSchema.parse(await send('/api/prizes/unlock', { token }));

export const agreeToNews = (token: string) => send('/api/prizes/news', { token });

export const fetchWeekly = async (signal: AbortSignal): Promise<Weekly> =>
  weeklySchema.parse(await request('/api/weekly', { signal }));

export const fetchHardest = async (signal: AbortSignal): Promise<Weekly> =>
  weeklySchema.parse(await request('/api/weekly/hardest', { signal }));
