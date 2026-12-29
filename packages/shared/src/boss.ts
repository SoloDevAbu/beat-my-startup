import { z } from 'zod';
import { plainText, TAUNT_COUNT, TEXT_LIMITS } from './text.ts';

// Renaming or removing an id breaks saved games. Adding one is safe for saved games, but a tab opened
// before the deploy cannot load a boss that uses it until it is refreshed.

export const BODY_IDS = [
  'clock',
  'hydra',
  'golem',
  'blob',
  'spider',
  'ghost',
  'robot',
  'kraken',
] as const;

export const ATTACK_IDS = [
  'aimed-shot',
  'spread-fan',
  'ring-burst',
  'spiral',
  'rain',
  'laser-sweep',
  'homing',
  'bouncer',
  'minefield',
  'charge',
  'shockwave',
  'wall-gap',
] as const;

export const ARENA_IDS = [
  'office',
  'server-room',
  'rooftop',
  'workshop',
  'market',
  'void',
] as const;

/** What the boss throws. This changes the look only, never the behaviour. */
export const PROP_IDS = [
  'orb',
  'paper',
  'envelope',
  'coin',
  'bug',
  'gear',
  'clock',
  'cloud',
  'chat',
  'lock',
  'box',
  'chart',
] as const;

export const DIFFICULTIES = ['easy', 'normal', 'hard'] as const;

export const bodyIdSchema = z.enum(BODY_IDS);
export const attackIdSchema = z.enum(ATTACK_IDS);
export const arenaIdSchema = z.enum(ARENA_IDS);
export const propIdSchema = z.enum(PROP_IDS);
export const difficultySchema = z.enum(DIFFICULTIES);

export type BodyId = z.infer<typeof bodyIdSchema>;
export type AttackId = z.infer<typeof attackIdSchema>;
export type ArenaId = z.infer<typeof arenaIdSchema>;
export type PropId = z.infer<typeof propIdSchema>;
export type Difficulty = z.infer<typeof difficultySchema>;

/** Six-digit hex, stored in lowercase. */
export const colorSchema = z
  .string()
  .regex(/^#[0-9a-f]{6}$/i)
  .toLowerCase();

/** Brand colors. The game must stay readable even when these are similar or very dark. */
export const paletteSchema = z.strictObject({
  primary: colorSchema,
  secondary: colorSchema,
  accent: colorSchema,
});
export type Palette = z.infer<typeof paletteSchema>;

export const ATTACK_COUNT = { min: 3, max: 5 } as const;

export const bossAttackSchema = z.strictObject({
  id: attackIdSchema,
  /** Shown with the attack's warning, for example "Overdue tasks". */
  label: plainText(TEXT_LIMITS.attackLabel),
});
export type BossAttack = z.infer<typeof bossAttackSchema>;

const line = plainText(TEXT_LIMITS.line);

/** The part of a boss that AI (or fallback content) chooses. */
export const bossDraftSchema = z.strictObject({
  productName: plainText(TEXT_LIMITS.productName),
  bossName: plainText(TEXT_LIMITS.bossName),
  bossTitle: plainText(TEXT_LIMITS.bossTitle),
  body: bodyIdSchema,
  arena: arenaIdSchema,
  prop: propIdSchema,
  /** Ordered by when they unlock: earlier entries appear in earlier stages. No repeats. */
  attacks: z
    .array(bossAttackSchema)
    .min(ATTACK_COUNT.min)
    .max(ATTACK_COUNT.max)
    .refine((list) => new Set(list.map((a) => a.id)).size === list.length, 'Attacks must differ'),
  introLine: line,
  taunts: z.array(line).min(TAUNT_COUNT.min).max(TAUNT_COUNT.max),
  /** Said when the last stage starts. */
  enrageLine: line,
  /** Said by the boss when the player wins. */
  defeatLine: line,
  /** Said by the boss when the player loses. */
  victoryLine: line,
});
export type BossDraft = z.infer<typeof bossDraftSchema>;

/** Everything the game needs to run one boss. This is the JSON saved for each game. */
export const bossConfigSchema = z.strictObject({
  ...bossDraftSchema.shape,
  version: z.literal(1),
  palette: paletteSchema,
  difficulty: difficultySchema,
});
export type BossConfig = z.infer<typeof bossConfigSchema>;
