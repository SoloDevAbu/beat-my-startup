import type { AiCallRecord, BossConfig } from '@bms/shared';
import { index, integer, sqliteTable, text } from 'drizzle-orm/sqlite-core';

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
    config: text({ mode: 'json' }).$type<BossConfig>().notNull(),
    status: text({ enum: ['draft', 'published', 'hidden'] })
      .notNull()
      .default('draft'),
    /** True once the maker has proven that they own the domain. */
    official: integer({ mode: 'boolean' }).notNull().default(false),
    createdAt: integer({ mode: 'timestamp_ms' }).notNull(),
    updatedAt: integer({ mode: 'timestamp_ms' }).notNull(),
  },
  (table) => [index('games_site_key').on(table.siteKey)],
);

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
    createdAt: integer({ mode: 'timestamp_ms' }).notNull(),
  },
  // The monthly budget check adds up costs by date.
  (table) => [index('ai_calls_created_at').on(table.createdAt)],
);
