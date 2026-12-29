import { z } from 'zod';
import { arenaIdSchema, bodyIdSchema } from './boss.ts';
import { MERGE_LEVELS, MERGE_NAME_MAX, mergeSetIdSchema } from './merge.ts';
import { plainText, TEXT_LIMITS } from './text.ts';

/** `main`, `second` and `trim` are the brand colors of the startup. The others never change. */
export const MERGE_COLORS = [
  'red',
  'orange',
  'yellow',
  'green',
  'mint',
  'blue',
  'purple',
  'pink',
  'brown',
  'skin',
  'gray',
  'white',
  'ink',
  'main',
  'second',
  'trim',
] as const;
const color = z.enum(MERGE_COLORS);
/** Units from the middle of the token. Its edge is at 14, so everything within 10 fits. */
const at = z.number().min(-13).max(13);
const size = z.number().positive().max(26);
/** 0 is the darkest shade of a color, 2 the color itself and 4 the lightest. */
const shade = z.int().min(0).max(4);
const corners = z.array(at).min(6).max(40);

/**
 * One brush stroke. The first four are round shapes with light, shadow and an ink line around them.
 * The others are flat, for details.
 */
export const mergeStrokeSchema = z.union([
  /** x, y, width, height */
  z.tuple([z.literal('block'), at, at, size, size, color]),
  /** Middle, then half the width and half the height */
  z.tuple([z.literal('ball'), at, at, size, size, color]),
  /** From, to, and the thickness at both ends */
  z.tuple([z.literal('limb'), at, at, at, at, size, size, color]),
  /** x and y of every corner */
  z.tuple([z.literal('poly'), corners, color]),
  z.tuple([z.literal('box'), at, at, size, size, color, shade]),
  z.tuple([z.literal('dot'), at, at, size, size, color, shade]),
  z.tuple([z.literal('fill'), corners, color, shade]),
  z.tuple([z.literal('line'), at, at, at, at, color, shade]),
  /** Text, its middle, and its height */
  z.tuple([z.literal('text'), z.string().min(1).max(6), at, at, size, color, shade]),
]);
export type MergeStroke = z.infer<typeof mergeStrokeSchema>;

/** One file in `merge-sets`: everything about one kind of startup. A new kind is only a new file. */
export const mergeSetSchema = z.strictObject({
  id: mergeSetIdSchema,
  introLine: plainText(TEXT_LIMITS.line),
  winLine: plainText(TEXT_LIMITS.line),
  loseLine: plainText(TEXT_LIMITS.line),
  /** The place and the music that fit, until a maker picks others. */
  arena: arenaIdSchema,
  song: bodyIdSchema,
  /** From the smallest thing to the one that wins. */
  items: z
    .array(
      z.strictObject({
        name: plainText(MERGE_NAME_MAX),
        draw: z.array(mergeStrokeSchema).min(1).max(40),
      }),
    )
    .length(MERGE_LEVELS),
});
export type MergeSet = z.infer<typeof mergeSetSchema>;
