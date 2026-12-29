import { z } from 'zod';
import { type BossConfig, bossConfigSchema } from './boss.ts';
import { MERGE_LEVELS, type MergeConfig, mergeConfigSchema } from './merge.ts';

export const GAME_KINDS = ['boss', 'merge'] as const;
export const gameKindSchema = z.enum(GAME_KINDS);
export type GameKind = z.infer<typeof gameKindSchema>;

/** The JSON saved for a game of any kind. */
export const gameConfigSchema = z.union([mergeConfigSchema, bossConfigSchema]);
export type GameConfig = z.infer<typeof gameConfigSchema>;

export const isMerge = (config: GameConfig): config is MergeConfig => 'kind' in config;

export const kindOf = (config: GameConfig): GameKind => (isMerge(config) ? 'merge' : 'boss');

/** What pages, previews and lists say about a game, so that they need no rules per kind. */
export interface GameWords {
  /** The boss, or the name of the puzzle. */
  name: string;
  subtitle: string;
  /** For links: "Fight The Deadline". */
  verb: string;
  question: string;
  /** Follows "I scored 900 ". */
  where: string;
  /** Starts a sentence that goes on with "about Taskly". */
  about: string;
  /** Describes the preview picture for people who cannot see it. */
  picture: string;
  winLine: string;
  loseLine: string;
}

export function gameWords(config: GameConfig): GameWords {
  return isMerge(config) ? mergeWords(config) : bossWords(config);
}

function mergeWords({ productName, names, winLine, loseLine }: MergeConfig): GameWords {
  const [first, last] = [names[0], names[MERGE_LEVELS - 1]];
  const name = `${productName} Merge`;
  return {
    name,
    subtitle: `From ${first} to ${last}`,
    verb: 'Play',
    question: `Can you make ${last}?`,
    where: `in ${name}`,
    about: 'A merge puzzle',
    picture: `Pixel-art pictures from ${first} to ${last}`,
    winLine,
    loseLine,
  };
}

function bossWords({ bossName, bossTitle, defeatLine, victoryLine }: BossConfig): GameWords {
  return {
    name: bossName,
    subtitle: bossTitle,
    verb: 'Fight',
    question: `Can you beat ${bossName}?`,
    where: `against ${bossName}`,
    about: 'A 45-second boss fight',
    picture: `Pixel-art boss ${bossName}: ${bossTitle}`,
    winLine: defeatLine,
    loseLine: victoryLine,
  };
}
