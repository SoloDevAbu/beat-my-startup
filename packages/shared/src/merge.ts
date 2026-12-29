import { z } from 'zod';
import { arenaIdSchema, bodyIdSchema, difficultySchema, paletteSchema } from './boss.ts';
import { plainText, TEXT_LIMITS } from './text.ts';

/**
 * The second game: things fall into a box, two equal ones become the next better thing, and making
 * the last one wins. Each set of pictures fits one kind of startup. A game picks a set and may give
 * the seven things names of its own.
 */
export const MERGE_SET_IDS = ['tasks', 'ai', 'music', 'video', 'shop', 'general'] as const;
export const mergeSetIdSchema = z.enum(MERGE_SET_IDS);
export type MergeSetId = z.infer<typeof mergeSetIdSchema>;

/** For the editor. */
export const MERGE_SET_LABELS: Readonly<Record<MergeSetId, string>> = {
  tasks: 'Productivity',
  ai: 'AI assistants',
  music: 'Music',
  video: 'Video',
  shop: 'Online shops',
  general: 'Anything else',
};

export const MERGE_LEVELS = 7;
/** Short enough for one line on the screen of a phone. */
export const MERGE_NAME_MAX = 20;

const line = plainText(TEXT_LIMITS.line);

export const mergeConfigSchema = z.strictObject({
  /** Boss fights have no `kind`, because they came first. */
  kind: z.literal('merge'),
  version: z.literal(1),
  productName: plainText(TEXT_LIMITS.productName),
  set: mergeSetIdSchema,
  /** From the smallest thing to the one that wins. */
  names: z.array(plainText(MERGE_NAME_MAX)).length(MERGE_LEVELS),
  introLine: line,
  winLine: line,
  loseLine: line,
  palette: paletteSchema,
  /** The place behind the box, shared with the boss fight. */
  arena: arenaIdSchema,
  /** Chooses the music. */
  song: bodyIdSchema,
  difficulty: difficultySchema,
});
export type MergeConfig = z.infer<typeof mergeConfigSchema>;

/** What `@bms/game` measures. The server never takes it from a browser: it plays the moves again. */
export interface MergeStats {
  outcome: 'win' | 'lose';
  score: number;
  /** The best thing that was made, from 1 to `MERGE_LEVELS`. */
  bestLevel: number;
  drops: number;
  durationMs: number;
}

/** One drop: the step it happened in, and where. */
export type MergeMove = readonly [step: number, x: number];

/** A game lasts at most 240 seconds of 60 steps, with 0.45 seconds between two drops. */
const MAX_STEP = 14_400;
const MAX_MOVES = 540;
export const mergeMovesSchema = z
  .array(z.tuple([z.int().min(1).max(MAX_STEP), z.int().min(0).max(360)]))
  .max(MAX_MOVES);
