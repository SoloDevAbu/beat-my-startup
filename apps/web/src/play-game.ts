import {
  type GameConfig,
  type GameKind,
  gameWords,
  isMerge,
  kindOf,
  type MergeStats,
  type PlayStats,
  type SubmitPlay,
} from '@bms/shared';
import type { GameHandle } from '@bms/shared/game';
import { loadMergeSet } from '@bms/shared/merge-sets';

type WithoutToken<T> = T extends unknown ? Omit<T, 'token'> : never;
/** What the server needs to know about one game that was played. */
export type PlayResult = WithoutToken<SubmitPlay>;

/** How one game ended, in words that fit its kind. */
export interface Ending {
  won: boolean;
  summary: string;
  /** For sharing when there is no score. */
  boast: string;
  result: PlayResult;
}

export type PlayEvent =
  { type: 'started' } | { type: 'ended'; ending: Ending } | { type: 'failed' };

/** The words on the buttons and screens around a game. */
export const PLAY_WORDS: Readonly<
  Record<
    GameKind,
    Record<'loading' | 'start' | 'resume' | 'again' | 'broken' | 'make' | 'clip', string>
  >
> = {
  boss: {
    loading: 'Waking the boss…',
    start: 'Fight!',
    resume: 'Back to the fight',
    again: 'Fight again',
    broken: 'The boss tripped',
    make: 'Make a boss for your startup',
    clip: 'boss-fight',
  },
  merge: {
    loading: 'Unpacking the box…',
    start: 'Play!',
    resume: 'Back to the game',
    again: 'Play again',
    broken: 'The box fell over',
    make: 'Make a game for your startup',
    clip: 'merge-game',
  },
};

export const playWords = (config: GameConfig) => PLAY_WORDS[kindOf(config)];

/** Loads the engine of this kind of game, and only that one. Null when the player has left. */
export async function mountAny(
  config: GameConfig,
  parent: HTMLElement,
  onEvent: (event: PlayEvent) => void,
  /** Loading takes a while, and the player may leave before the engine starts. */
  hasLeft: () => boolean,
): Promise<GameHandle | null> {
  if (isMerge(config)) {
    // The engine asks for the pictures too. Asking now loads both at the same time, and a failure
    // here comes up again there.
    loadMergeSet(config.set).catch(() => {});
    const { mountMerge } = await import('@bms/game/merge');
    if (hasLeft()) return null;
    return mountMerge({
      parent,
      config,
      onEvent(event) {
        if (event.type !== 'ended') return onEvent(event);
        const { stats, rules, moves } = event;
        const result = { rules, moves: moves.map(([step, x]): [number, number] => [step, x]) };
        onEvent({ type: 'ended', ending: { ...describeMerge(config.names, stats), result } });
      },
    });
  }
  const { mountGame } = await import('@bms/game');
  if (hasLeft()) return null;
  return mountGame({
    parent,
    config,
    onEvent(event) {
      if (event.type === 'stage') return;
      if (event.type !== 'ended') return onEvent(event);
      const { stats } = event;
      const { name } = gameWords(config);
      onEvent({ type: 'ended', ending: { ...describeFight(name, stats), result: { stats } } });
    },
  });
}

const secondsOf = (stats: { durationMs: number }) => (stats.durationMs / 1_000).toFixed(1);

function describeMerge(names: string[], stats: MergeStats): Omit<Ending, 'result'> {
  const best = names[stats.bestLevel - 1];
  const last = names.at(-1);
  if (stats.outcome === 'win') {
    const seconds = secondsOf(stats);
    return {
      won: true,
      summary: `You made ${last} in ${seconds} seconds.`,
      boast: `I made ${last} in ${seconds} seconds. Can you?`,
    };
  }
  return {
    won: false,
    summary: `You got as far as ${best}. The goal is ${last}.`,
    boast: `I got as far as ${best}. Can you make ${last}?`,
  };
}

function describeFight(name: string, stats: PlayStats): Omit<Ending, 'result'> {
  if (stats.outcome === 'win') {
    const seconds = secondsOf(stats);
    return {
      won: true,
      summary: `${name} is beaten in ${seconds} seconds.`,
      boast: `I beat ${name} in ${seconds} seconds. Can you?`,
    };
  }
  const left = Math.max(1, Math.round((1_000 - stats.bossDamagePermille) / 10));
  return {
    won: false,
    summary: `${name} had ${left}% health left.`,
    boast: `${name} beat me with ${left}% health left. Can you do better?`,
  };
}
