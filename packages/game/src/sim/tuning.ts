import type { Difficulty } from '@bms/shared';

/** Balance numbers. `pnpm balance` shows what a change does to the simulated players. */
export interface Tuning {
  hearts: number;
  bossHp: number;
  /** Multiplies the speed of bullets, beams and rings. */
  speed: number;
  /** Multiplies every warning. */
  warning: number;
  /** Seconds between attacks, by stage. */
  rest: readonly [number, number, number];
  /** Seconds between extra aimed shots during light attacks, by stage. 0 means none. */
  pester: readonly [number, number, number];
}

export const TUNING: Record<Difficulty, Tuning> = {
  easy: {
    hearts: 4,
    bossHp: 225,
    speed: 0.85,
    warning: 1.15,
    rest: [0.7, 0.5, 0.3],
    pester: [0, 0, 1.4],
  },
  normal: {
    hearts: 3,
    bossHp: 275,
    speed: 1.03,
    warning: 1,
    rest: [0.5, 0.3, 0.1],
    pester: [0, 0.9, 0.55],
  },
  hard: {
    hearts: 3,
    bossHp: 285,
    speed: 1.12,
    warning: 0.9,
    rest: [0.4, 0.2, 0],
    pester: [1.6, 0.8, 0.5],
  },
};
