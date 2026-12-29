import type { AttackId, BossAttack, BossConfig } from '@bms/shared';
import type { Rng } from './rng.ts';
import type { Tuning } from './tuning.ts';

/** What the player asks for in one step. Moves are in world units and are capped by the fight. */
export interface FightInput {
  moveX: number;
  moveY: number;
  dash: boolean;
}

export interface Bullet {
  id: number;
  /** The attack it came from. */
  by: AttackId;
  kind: 'shot' | 'homing' | 'bouncer';
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  /** Seconds left. */
  life: number;
  /** Hits it can take from the player. 0 means it cannot be shot down. */
  hp: number;
}

export interface PlayerShot {
  id: number;
  x: number;
  y: number;
}

interface ZoneTimes {
  id: number;
  by: AttackId;
  /** Seconds until it can hurt. Drawn as a warning until then. */
  warn: number;
  warnTotal: number;
  /** Seconds it can hurt for after the warning. 0 means it is only a warning. */
  live: number;
}

/** Areas: first a warning, then (when `live` is above 0) a danger. Angles are in radians. */
export type ZoneShape =
  | { shape: 'circle'; x: number; y: number; radius: number }
  | { shape: 'beam'; x: number; y: number; angle: number; spin: number; half: number }
  | {
      shape: 'ring';
      x: number;
      y: number;
      radius: number;
      speed: number;
      half: number;
      gaps: number[];
      gapHalf: number;
    }
  /**
   * Warnings only. The danger arrives as bullets or as the boss itself. Lanes and gaps stay marked
   * until the bullets have passed, and `launch` is when those start, in seconds from the beginning.
   */
  | { shape: 'lane'; x: number; half: number; launch: number }
  | { shape: 'fan'; x: number; y: number; angle: number; half: number }
  | { shape: 'charge-up'; look: 'ring' }
  | { shape: 'charge-up'; look: 'spiral'; angle: number; spin: number; arms: number }
  | { shape: 'charge-up'; look: 'homing'; angles: number[] }
  | { shape: 'gap'; x: number; half: number; launch: number; speed: number };

export type Zone = ZoneTimes & ZoneShape;

export type SimEvent =
  | { type: 'attack'; id: AttackId; label: string }
  | { type: 'fire'; x: number; y: number }
  | { type: 'blast'; x: number; y: number; radius: number }
  | { type: 'slam'; x: number; y: number }
  | { type: 'boss-hit'; x: number; y: number }
  | { type: 'shot-down'; x: number; y: number }
  | { type: 'player-hit'; x: number; y: number; by: AttackId }
  | { type: 'dash'; x: number; y: number }
  /** The player dashed through danger and now fires three times as much. */
  | { type: 'counter'; x: number; y: number }
  | { type: 'stage'; stage: 2 | 3 }
  /** The boss is almost beaten and attacks without rest. */
  | { type: 'last-stand' }
  | { type: 'over'; outcome: 'win' | 'lose' };

export interface Player {
  x: number;
  y: number;
  hp: number;
  /** Last direction moved, as a unit vector. A dash goes this way. */
  faceX: number;
  faceY: number;
  hurt: number;
  dash: number;
  dashX: number;
  dashY: number;
  dashSafe: number;
  dashCooldown: number;
  dashCountered: boolean;
  counter: number;
  shotTimer: number;
}

export interface Boss {
  x: number;
  y: number;
  hp: number;
  maxHp: number;
  stage: 1 | 2 | 3;
  /** Where an attack has sent it, or null while it drifts. */
  goal: { x: number; y: number; speed: number } | null;
  /** True while touching it hurts. */
  ramming: boolean;
}

export interface Fight {
  readonly config: BossConfig;
  readonly tuning: Tuning;
  readonly rng: Rng;
  step: number;
  phase: 'intro' | 'fight' | 'shift' | 'over';
  outcome: 'win' | 'lose' | null;
  player: Player;
  boss: Boss;
  bullets: Bullet[];
  shots: PlayerShot[];
  zones: Zone[];
  /** Actions of the running attack, by the step they happen on. */
  queue: { step: number; run: () => void }[];
  attack: BossAttack | null;
  /** The step when the next attack starts, or when the current pause ends. */
  nextStep: number;
  bag: BossAttack[];
  lastAttack: AttackId | null;
  /** True until the first attack of a stage has been picked. */
  stageFresh: boolean;
  hitsTaken: number;
  dashes: number;
  nextId: number;
  lastStand: boolean;
  /** What happened in the last step. */
  events: SimEvent[];
}
