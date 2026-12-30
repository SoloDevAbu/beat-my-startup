import type { AiCallRecord, GameConfig, PaymentEvent } from '@bms/shared';
import { sql } from 'drizzle-orm';
import {
  index,
  integer,
  primaryKey,
  sqliteTable,
  text,
  uniqueIndex,
} from 'drizzle-orm/sqlite-core';

const timestamp = () => integer({ mode: 'timestamp_ms' }).notNull();

// Better Auth reads and writes these four tables. Its docs decide their columns.
export const users = sqliteTable('users', {
  id: text().primaryKey(),
  name: text().notNull(),
  email: text().notNull().unique(),
  emailVerified: integer({ mode: 'boolean' }).notNull().default(false),
  image: text(),
  createdAt: timestamp(),
  updatedAt: timestamp(),
});

export const sessions = sqliteTable(
  'sessions',
  {
    id: text().primaryKey(),
    token: text().notNull().unique(),
    userId: text()
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    expiresAt: timestamp(),
    ipAddress: text(),
    userAgent: text(),
    createdAt: timestamp(),
    updatedAt: timestamp(),
  },
  (table) => [index('sessions_user_id').on(table.userId)],
);

export const accounts = sqliteTable(
  'accounts',
  {
    id: text().primaryKey(),
    accountId: text().notNull(),
    providerId: text().notNull(),
    userId: text()
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    accessToken: text(),
    refreshToken: text(),
    idToken: text(),
    accessTokenExpiresAt: integer({ mode: 'timestamp_ms' }),
    refreshTokenExpiresAt: integer({ mode: 'timestamp_ms' }),
    scope: text(),
    password: text(),
    createdAt: timestamp(),
    updatedAt: timestamp(),
  },
  (table) => [index('accounts_user_id').on(table.userId)],
);

export const verifications = sqliteTable(
  'verifications',
  {
    id: text().primaryKey(),
    identifier: text().notNull(),
    value: text().notNull(),
    expiresAt: timestamp(),
    createdAt: timestamp(),
    updatedAt: timestamp(),
  },
  (table) => [index('verifications_identifier').on(table.identifier)],
);

/** One counter per limit and person. Old rows are removed by the code that writes new ones. */
export const rateLimits = sqliteTable(
  'rate_limits',
  {
    /** A hash, because keys are made from IP and email addresses. */
    key: text().primaryKey(),
    count: integer().notNull(),
    expiresAt: timestamp(),
  },
  (table) => [index('rate_limits_expires_at').on(table.expiresAt)],
);

export const games = sqliteTable(
  'games',
  {
    id: text().primaryKey(),
    slug: text().notNull().unique(),
    /** Goes up by one on every edit of the config. */
    revision: integer().notNull().default(1),
    siteUrl: text().notNull(),
    /** Normalized URL, used to find earlier results for the same site. */
    siteKey: text().notNull(),
    config: text({ mode: 'json' }).$type<GameConfig>().notNull(),
    status: text({ enum: ['draft', 'published', 'hidden'] })
      .notNull()
      .default('draft'),
    /** True once the maker has proven that they own the domain. */
    official: integer({ mode: 'boolean' }).notNull().default(false),
    /** Null until the maker signs in. */
    ownerId: text().references(() => users.id, { onDelete: 'cascade' }),
    /** SHA-256 of the cookie that made this game, so that a visitor can edit it before signing in. */
    makerKeyHash: text(),
    /** Set by an admin. The boss is featured, with a "Sponsored" label, until then. */
    sponsoredUntil: integer({ mode: 'timestamp_ms' }),
    createdAt: timestamp(),
    updatedAt: timestamp(),
  },
  (table) => [
    index('games_site_key').on(table.siteKey),
    // With the status in it, because SQLite would otherwise pick `games_status` and read everybody's games.
    index('games_owner').on(table.ownerId, table.status),
    index('games_maker_key_hash').on(table.makerKeyHash),
    // For the public lists, and for the check against games that were taken down.
    index('games_status').on(table.status, table.official),
  ],
);

/** Bosses made by AI, so that a second game about the same site costs nothing. */
export const siteBosses = sqliteTable('site_bosses', {
  /** The address of the site. Merge games have `merge:` and their set in front, see `createGame`. */
  siteKey: text().primaryKey(),
  /** Results of an older prompt are not used again. */
  promptVersion: integer().notNull(),
  config: text({ mode: 'json' }).$type<GameConfig>().notNull(),
  createdAt: timestamp(),
});
/** One finished fight. Its id is that of the play session, so a session is saved only once. */
export const plays = sqliteTable(
  'plays',
  {
    /** Proof of a win, so only the player's own browser may get it. */
    id: text().primaryKey(),
    /** For public links, such as score cards. */
    shareId: text().notNull().unique(),
    gameId: text()
      .notNull()
      .references(() => games.id, { onDelete: 'cascade' }),
    revision: integer().notNull(),
    outcome: text({ enum: ['win', 'lose'] }).notNull(),
    score: integer().notNull(),
    durationMs: integer().notNull(),
    /** False when the result failed a plausibility check: no stats, leaderboard or prize. */
    accepted: integer({ mode: 'boolean' }).notNull(),
    /** What the player chose to be called on the leaderboard. Null until they enter it. */
    playerName: text(),
    createdAt: timestamp(),
  },
  (table) => [
    // Without this, deleting one game reads the fights of all games.
    index('plays_game').on(table.gameId),
    // Only what a leaderboard shows, so that a flood of fights without a name cannot slow it down.
    index('plays_leaderboard')
      .on(table.gameId, sql`${table.score} DESC`, table.createdAt)
      .where(sql`${table.playerName} IS NOT NULL`),
  ],
);

/** Counters per game and UTC day, so that stats never have to read every play. */
export const gameDays = sqliteTable(
  'game_days',
  {
    gameId: text()
      .notNull()
      .references(() => games.id, { onDelete: 'cascade' }),
    /** For example 2026-12-29. */
    day: text().notNull(),
    plays: integer().notNull(),
    wins: integer().notNull(),
    shares: integer().notNull(),
  },
  (table) => [primaryKey({ columns: [table.gameId, table.day] })],
);

/** From the "remove my site" page. */
export const removalRequests = sqliteTable('removal_requests', {
  id: text().primaryKey(),
  /** As the person typed it: a game link or a website. */
  url: text().notNull(),
  email: text().notNull(),
  reason: text().notNull(),
  createdAt: timestamp(),
});

export const aiCalls = sqliteTable(
  'ai_calls',
  {
    id: text().primaryKey(),
    siteKey: text().notNull(),
    attempt: integer().$type<AiCallRecord['attempt']>().notNull(),
    result: text({ enum: ['ok', 'invalid-output', 'refused', 'error'] }).notNull(),
    model: text().notNull(),
    inputTokens: integer().notNull(),
    outputTokens: integer().notNull(),
    costMicros: integer().notNull(),
    durationMs: integer().notNull(),
    createdAt: timestamp(),
  },
  // The monthly budget check adds up costs by date.
  (table) => [index('ai_calls_created_at').on(table.createdAt)],
);

/**
 * Everything the payment service confirmed. Rows are never changed: what an account may use is
 * worked out from them, so repeated and late events are harmless. There is no link to `users`,
 * because the record of a payment must outlive the account.
 */
export const paymentEvents = sqliteTable(
  'payment_events',
  {
    /** The service's own id, so that a repeated event is saved once. */
    id: text().primaryKey(),
    accountId: text().notNull(),
    event: text({ mode: 'json' }).$type<PaymentEvent>().notNull(),
    receivedAt: timestamp(),
  },
  (table) => [index('payment_events_account_id').on(table.accountId)],
);

/** What a maker gives to the winners of a game. */
export const prizes = sqliteTable('prizes', {
  gameId: text()
    .primaryKey()
    .references(() => games.id, { onDelete: 'cascade' }),
  label: text().notNull(),
  /** Read it only for the maker and for a verified winner. */
  code: text().notNull(),
});

/** An email address that a winner typed, and the link that was sent to it. Removed after a day. */
export const prizeClaims = sqliteTable(
  'prize_claims',
  {
    /** SHA-256 of the token in the link. */
    tokenHash: text().primaryKey(),
    gameId: text()
      .notNull()
      .references(() => games.id, { onDelete: 'cascade' }),
    playId: text().notNull(),
    email: text().notNull(),
    expiresAt: timestamp(),
  },
  (table) => [index('prize_claims_expires_at').on(table.expiresAt)],
);

/** People who won and proved their email. One row, and so one prize, per game and email. */
export const winners = sqliteTable(
  'winners',
  {
    /** Random. The "manage your data" link holds it, so never show it anywhere else. */
    id: text().primaryKey(),
    gameId: text()
      .notNull()
      .references(() => games.id, { onDelete: 'cascade' }),
    email: text().notNull(),
    /** One win gives a prize to one person. */
    playId: text().notNull().unique(),
    /** What they won. A new prize of the maker is for later winners. */
    prizeLabel: text().notNull(),
    prizeCode: text().notNull(),
    verifiedAt: timestamp(),
    /** When they agreed to get news from the maker. Null means no, and the maker never sees them. */
    newsConsentAt: integer({ mode: 'timestamp_ms' }),
  },
  (table) => [uniqueIndex('winners_game_id_email').on(table.gameId, table.email)],
);
