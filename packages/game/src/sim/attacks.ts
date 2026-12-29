import type { AttackId } from '@bms/shared';
import { BOSS, FIELD, STEPS_PER_SECOND, WORLD } from './constants.ts';
import type { Bullet, Fight, ZoneShape } from './types.ts';

/**
 * An attack plans everything it will do with `at` and returns how long it lasts in seconds.
 * Rule: nothing may hurt before the player has seen a warning for it. `fight.test.ts` checks this.
 */
type Attack = (a: AttackTools, level: 1 | 2 | 3) => number;

const DOWN = Math.PI / 2;
const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));

/** The small set of actions that attacks are built from. */
export class AttackTools {
  private readonly fight: Fight;
  private readonly by: AttackId;
  private readonly start: number;

  constructor(fight: Fight, by: AttackId) {
    this.fight = fight;
    this.by = by;
    this.start = fight.step;
  }

  get rng() {
    return this.fight.rng;
  }
  get boss() {
    return this.fight.boss;
  }
  get player() {
    return this.fight.player;
  }
  /** Speed multiplier of this difficulty. */
  get speed() {
    return this.fight.tuning.speed;
  }

  /** Length of a warning, adjusted for difficulty. */
  warning(seconds: number): number {
    return seconds * this.fight.tuning.warning;
  }

  at(seconds: number, run: () => void): void {
    this.fight.queue.push({ step: this.start + Math.round(seconds * STEPS_PER_SECOND), run });
  }

  /** Holds the boss at a point. It drifts again when the attack ends. */
  moveBoss(x: number, y: number = BOSS.home.y, speed = 260): void {
    this.fight.boss.goal = { x, y, speed };
  }

  hold(): void {
    this.moveBoss(this.boss.x, this.boss.y);
  }

  zone(shape: ZoneShape, warn: number, live = 0): void {
    const { fight, by } = this;
    fight.zones.push({ id: fight.nextId++, by, warn, warnTotal: warn, live, ...shape });
  }

  shoot(x: number, y: number, angle: number, speed: number, extra: Partial<Bullet> = {}): void {
    const v = speed * this.speed;
    this.fight.bullets.push({
      id: this.fight.nextId++,
      by: this.by,
      kind: 'shot',
      x,
      y,
      vx: Math.cos(angle) * v,
      vy: Math.sin(angle) * v,
      radius: 8,
      life: 8,
      hp: 0,
      ...extra,
    });
  }

  aim(): number {
    return Math.atan2(this.player.y - this.boss.y, this.player.x - this.boss.x);
  }

  emit(event: Fight['events'][number]): void {
    this.fight.events.push(event);
  }

  fire(): void {
    this.emit({ type: 'fire', x: this.boss.x, y: this.boss.y });
  }
}

const aimedShot: Attack = (a, level) => {
  const volleys = 2 + level;
  const warn = a.warning(0.55);
  const every = warn + 0.3;
  a.hold();
  for (let i = 0; i < volleys; i++) {
    a.at(i * every, () => {
      const angle = a.aim();
      const angles = level === 1 ? [angle] : [angle, angle - 0.24, angle + 0.24];
      for (const each of angles) {
        const half = each === angle ? 9 : 5;
        a.zone({ shape: 'beam', x: a.boss.x, y: a.boss.y, angle: each, spin: 0, half }, warn);
      }
      for (let n = 0; n < 3; n++) {
        a.at(i * every + warn + n * 0.07, () => {
          a.fire();
          for (const each of angles) a.shoot(a.boss.x, a.boss.y, each, 420);
        });
      }
    });
  }
  return volleys * every + 0.3;
};

const spreadFan: Attack = (a, level) => {
  const volleys = 1 + level;
  const count = 6 + level * 2;
  const warn = a.warning(0.55);
  const every = warn + 0.3;
  const half = 0.85;
  a.hold();
  for (let i = 0; i < volleys; i++) {
    a.at(i * every, () => {
      const angle = clamp(a.aim(), 0.9, Math.PI - 0.9);
      a.zone({ shape: 'fan', x: a.boss.x, y: a.boss.y, angle, half }, warn);
      a.at(i * every + warn, () => {
        a.fire();
        for (let n = 0; n < count; n++) {
          a.shoot(a.boss.x, a.boss.y, angle - half + (2 * half * n) / (count - 1), 265);
        }
      });
    });
  }
  return volleys * every + 0.5;
};

const ringBurst: Attack = (a, level) => {
  const rings = 1 + level;
  const count = 18 + level * 5;
  const warn = a.warning(0.7);
  const every = 0.6;
  const turn = a.rng.next();
  a.hold();
  a.zone({ shape: 'charge-up', x: a.boss.x, y: a.boss.y }, warn);
  for (let i = 0; i < rings; i++) {
    a.at(warn + i * every, () => {
      a.fire();
      for (let n = 0; n < count; n++) {
        // Every second ring fills the gaps of the one before.
        a.shoot(a.boss.x, a.boss.y, ((n + turn + i / 2) / count) * Math.PI * 2, 190);
      }
    });
  }
  return warn + rings * every + 0.6;
};

const spiral: Attack = (a, level) => {
  const arms = 2 + level;
  const warn = a.warning(0.75);
  const length = 2.4 + level * 0.3;
  const every = 0.11;
  const spin = a.rng.sign() * 1.15;
  const first = a.rng.range(0, Math.PI * 2);
  a.moveBoss(BOSS.home.x);
  a.at(0.25, () => a.zone({ shape: 'charge-up', x: BOSS.home.x, y: a.boss.y }, warn));
  for (let i = 0; i * every < length; i++) {
    a.at(0.25 + warn + i * every, () => {
      if (i % 4 === 0) a.fire();
      for (let n = 0; n < arms; n++) {
        const angle = first + spin * i * every + (n / arms) * Math.PI * 2;
        a.shoot(a.boss.x, a.boss.y, angle, 165, { radius: 7 });
      }
    });
  }
  return 0.25 + warn + length + 0.7;
};

const rain: Attack = (a, level) => {
  const lanes = 9;
  const width = WORLD.width / lanes;
  const waves = 3 + level;
  const filled = 2 + level;
  const warn = a.warning(0.65);
  const every = 0.72;
  for (let i = 0; i < waves; i++) {
    a.at(i * every, () => {
      const order = a.rng.shuffle(Array.from({ length: lanes }, (_, n) => n));
      const near = clamp(Math.floor(a.player.x / width), 0, lanes - 1);
      // One lane is always above the player, so standing still is never the answer.
      const chosen = [near, ...order.filter((n) => n !== near)].slice(0, filled);
      a.at(i * every + warn, () => a.fire());
      for (const lane of chosen) {
        const x = (lane + 0.5) * width;
        a.zone({ shape: 'lane', x, half: width / 2 - 3 }, warn);
        a.at(i * every + warn, () => a.shoot(x, 150, DOWN, 430, { radius: 11 }));
      }
    });
  }
  return waves * every + warn + 0.9;
};

const laserSweep: Attack = (a, level) => {
  const sweeps = level;
  const warn = a.warning(0.85);
  const length = 1.5 / a.speed;
  const every = warn + length + 0.15;
  const side = a.rng.sign();
  a.moveBoss(BOSS.home.x);
  for (let i = 0; i < sweeps; i++) {
    a.at(0.35 + i * every, () => {
      // From one side to most of the way across. The far side stays safe.
      const from = i % 2 === 0 ? side : -side;
      const x = BOSS.home.x;
      const y = BOSS.home.y;
      const angle = DOWN + from * 0.62;
      const spin = (-from * 0.84) / length;
      a.zone({ shape: 'beam', x, y, angle, spin, half: 9 }, warn, length);
      a.at(0.35 + i * every + warn, () => a.fire());
    });
  }
  return 0.35 + sweeps * every + 0.2;
};

const homing: Attack = (a, level) => {
  const count = 2 + level;
  const warn = a.warning(0.7);
  const every = 0.45;
  a.hold();
  a.zone({ shape: 'charge-up', x: a.boss.x, y: a.boss.y }, warn);
  for (let i = 0; i < count; i++) {
    a.at(warn + i * every, () => {
      a.fire();
      const side = i % 2 === 0 ? 1 : -1;
      const extra = { kind: 'homing', radius: 9, life: 3.6, hp: 3 } as const;
      a.shoot(a.boss.x, a.boss.y, DOWN + side * 1.1, 185, extra);
    });
  }
  return warn + count * every + 2.4;
};

const bouncer: Attack = (a, level) => {
  const count = 2 + level;
  const warn = a.warning(0.6);
  const first = a.rng.sign();
  a.hold();
  for (let i = 0; i < count; i++) {
    const side = i % 2 === 0 ? first : -first;
    const angle = DOWN + side * a.rng.range(0.45, 0.85);
    const start = i * 0.4;
    a.at(start, () => {
      const { x, y } = a.boss;
      a.zone({ shape: 'beam', x, y, angle, spin: 0, half: 14 }, warn);
      a.at(start + warn, () => {
        a.fire();
        a.shoot(x, y, angle, 235, { kind: 'bouncer', radius: 15, life: 4.2 });
      });
    });
  }
  return warn + count * 0.4 + 2.6;
};

const minefield: Attack = (a, level) => {
  const waves = 2 + level;
  const count = 6 + level * 2;
  const warn = a.warning(0.9);
  const every = 0.85;
  const radius = 48;
  for (let i = 0; i < waves; i++) {
    a.at(i * every, () => {
      const spots = [{ x: a.player.x, y: a.player.y }];
      // Try random spots and keep those that do not overlap too much.
      for (let tries = 0; tries < 40 && spots.length < count; tries++) {
        const x = a.rng.range(FIELD.left + 20, FIELD.right - 20);
        const y = a.rng.range(FIELD.top + 40, FIELD.bottom - 10);
        if (spots.every((s) => Math.hypot(s.x - x, s.y - y) > radius * 1.7)) spots.push({ x, y });
      }
      for (const spot of spots) {
        a.zone({ shape: 'circle', ...spot, radius }, warn, 0.18);
        a.at(i * every + warn, () => a.emit({ type: 'blast', ...spot, radius }));
      }
    });
  }
  return waves * every + 0.3;
};

const charge: Attack = (a, level) => {
  const slams = level;
  const warn = a.warning(0.75);
  const top = BOSS.home.y - 18;
  const floor = FIELD.bottom - 26;
  const speed = 1_150 * a.speed;
  const fall = (floor - top) / speed + 0.04;
  const every = warn + fall + 1.15;
  for (let i = 0; i < slams; i++) {
    const start = i * every;
    a.at(start, () => {
      const x = clamp(a.player.x, 50, WORLD.width - 50);
      a.moveBoss(x, top, 520);
      a.zone({ shape: 'lane', x, half: BOSS.radius - 4 }, warn);
      a.at(start + warn, () => {
        a.boss.ramming = true;
        a.moveBoss(x, floor, speed);
      });
    });
    a.at(start + warn + fall, () => {
      a.boss.ramming = false;
      a.emit({ type: 'slam', x: a.boss.x, y: a.boss.y });
      // Debris flies up from the hole a moment later, inside a marked fan.
      const { x, y } = a.boss;
      const wait = a.warning(0.45);
      a.zone({ shape: 'fan', x, y, angle: -DOWN, half: 0.3 + level * 0.22 }, wait);
      a.at(start + warn + fall + wait, () => {
        a.fire();
        for (const side of [-1, 1]) {
          for (let n = 1; n <= level + 1; n++) {
            a.shoot(x, y, -DOWN + side * n * 0.22, 210, { radius: 7 });
          }
        }
      });
      a.moveBoss(BOSS.home.x, BOSS.home.y, 620);
    });
  }
  return slams * every;
};

const shockwave: Attack = (a, level) => {
  const waves = 1 + level;
  const warn = a.warning(0.8);
  const every = 1.15;
  const speed = 235 * a.speed;
  a.moveBoss(BOSS.home.x);
  for (let i = 0; i < waves; i++) {
    a.at(0.2 + i * every, () => {
      const { x, y } = BOSS.home;
      // The gap is close to the player but never where they already are.
      const angle = Math.atan2(a.player.y - y, a.player.x - x);
      const step = a.rng.range(0.3, 0.45);
      const side = angle > DOWN ? -1 : 1;
      const gaps = [clamp(angle + side * step, DOWN - 0.4, DOWN + 0.4)];
      const ring = { shape: 'ring', x, y, radius: BOSS.radius, speed, half: 6 } as const;
      a.zone({ ...ring, gaps, gapHalf: 0.19 }, warn, 620 / speed);
      a.at(0.2 + i * every + warn, () => a.fire());
    });
  }
  return 0.2 + waves * every + warn + 1.1;
};

const wallGap: Attack = (a, level) => {
  const rows = 2 + level;
  const warn = a.warning(0.75);
  const every = 1;
  const half = 44;
  const spacing = 24;
  let gap = a.player.x;
  for (let i = 0; i < rows; i++) {
    a.at(i * every, () => {
      // Far enough to need a move, close enough to reach in time.
      const shift = a.rng.range(60, 115);
      const side = gap > WORLD.width / 2 ? -1 : 1;
      gap = clamp(gap + side * shift, half + 12, WORLD.width - half - 12);
      const x = gap;
      a.zone({ shape: 'gap', x, half }, warn);
      a.at(i * every + warn, () => {
        a.fire();
        for (let bx = spacing / 2; bx < WORLD.width; bx += spacing) {
          if (Math.abs(bx - x) > half) a.shoot(bx, 170, DOWN, 225);
        }
      });
    });
  }
  return rows * every + warn + 1.3;
};

export const ATTACKS: Record<AttackId, Attack> = {
  'aimed-shot': aimedShot,
  'spread-fan': spreadFan,
  'ring-burst': ringBurst,
  spiral,
  rain,
  'laser-sweep': laserSweep,
  homing,
  bouncer,
  minefield,
  charge,
  shockwave,
  'wall-gap': wallGap,
};
