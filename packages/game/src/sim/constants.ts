/** The fight runs in a fixed 360 x 640 portrait world, 60 steps a second. The view scales it. */
export const WORLD = { width: 360, height: 640 } as const;
export const STEPS_PER_SECOND = 60;
export const DT = 1 / STEPS_PER_SECOND;

/** Where the player may fly. The boss lives above it. */
export const FIELD = { left: 14, right: 346, top: 220, bottom: 612 } as const;

export const PLAYER = {
  /** Only this small core can be hit. The drawn ship is bigger, so close calls go to the player. */
  radius: 5,
  maxSpeed: 480,
  shotInterval: 0.1,
  shotSpeed: 780,
  shotRadius: 5,
  /** Safe time after a hit. */
  hurtTime: 1.3,
  dashTime: 0.16,
  dashDistance: 92,
  /** Safe time from the start of a dash. */
  dashSafeTime: 0.32,
  dashCooldown: 1.1,
  /** Triple fire after dashing through danger. */
  counterTime: 1.6,
} as const;

export const BOSS = {
  radius: 44,
  home: { x: 180, y: 122 },
  driftSpeed: 120,
} as const;

/** Share of the boss's health where stage 2, stage 3 and the last stand begin. */
export const STAGE_HP = { second: 0.72, third: 0.4, lastStand: 0.16 } as const;

/** Speeds and starting heights that the simulated players also need. */
export const RAIN = { top: 150, speed: 430 } as const;
export const RAM = { top: 104, speed: 1_150 } as const;
export const WALL = { top: 170, speed: 235 } as const;

export const TIMING = {
  intro: 1.5,
  /** Pause between stages: danger is cleared and the boss cannot be hurt. */
  stageShift: 1.4,
  /** After this the boss stops resting between attacks. */
  overtime: 60,
  /** A fight that is still running now is lost. The HUD counts down to it. */
  limit: 90,
} as const;
