import type { BossConfig } from './boss.ts';
import type { PlayStats } from './play.ts';

/**
 * Public API of `@bms/game`. Import these types from `@bms/shared/game`: they need browser types,
 * so they stay out of the main entry that the API uses.
 *
 * The game owns the canvas: the fight, the HUD and the sound. The page around it owns the
 * start and end screens, the score card and every network call.
 */
export type GameEvent =
  | { type: 'started'; seed: number }
  | { type: 'stage'; stage: 2 | 3 }
  | { type: 'ended'; stats: PlayStats }
  /** The game broke after it was mounted. The page should show a message and a retry button. */
  | { type: 'failed'; message: string };

export interface MountGameOptions {
  /** The canvas fills this element and follows its size. */
  parent: HTMLElement;
  config: BossConfig;
  onEvent: (event: GameEvent) => void;
  muted?: boolean;
  /** Turns off screen shake and flashes. The page passes the system setting by default. */
  reducedMotion?: boolean;
}

export interface GameHandle {
  /**
   * Starts a fight, or restarts at once if one is running. The same config, seed and inputs
   * always give the same fight. Call it from a tap or key press so the browser allows sound.
   */
  start(seed: number): void;
  /** The page calls this when the tab is hidden. The game does not pause by itself. */
  pause(): void;
  resume(): void;
  setMuted(muted: boolean): void;
  setReducedMotion(reduced: boolean): void;
  /** Video and sound for clip recording, or null when the browser does not support it. */
  captureStream(): MediaStream | null;
  /** Stops everything and removes the canvas. No events are sent after this. */
  destroy(): void;
}

/**
 * `mountGame` in `@bms/game`. Resolves when `start` can be called. Rejects when the game cannot
 * load, for example without WebGL and canvas support.
 */
export type MountGame = (options: MountGameOptions) => Promise<GameHandle>;
