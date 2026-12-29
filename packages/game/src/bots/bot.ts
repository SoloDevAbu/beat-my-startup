import { BOSS, DT, FIELD, PLAYER, RAIN, RAM, STEPS_PER_SECOND } from '../sim/constants.ts';
import { angleDiff, BOUNCE_AREA, bounce, gapsAhead, zoneHits } from '../sim/hazards.ts';
import { Rng } from '../sim/rng.ts';
import type { Boss, Bullet, Fight, FightInput, Zone } from '../sim/types.ts';

/**
 * A simulated player. It sees the fight late, watches only a few threats, misjudges distances and
 * moves at a human speed. The numbers are guesses about people, not measurements of them.
 */
export interface Skill {
  /** Seconds between something happening and the bot seeing it. */
  reaction: number;
  /** Seconds between decisions. */
  think: number;
  /** World units a second. */
  speed: number;
  /** How far ahead it plans, in seconds. */
  horizon: number;
  /** Typical mistake when judging the distance to a threat, in world units. */
  misjudge: number;
  /** How many threats it can follow at once. */
  attention: number;
  /** Chance to dash when it sees that it is about to be hit. */
  dashSense: number;
  /** Chance, for each decision, of a short lapse where it keeps doing what it did. */
  lapse: number;
}

export const SKILLS = {
  beginner: {
    reaction: 0.38,
    think: 0.22,
    speed: 190,
    horizon: 0.55,
    misjudge: 13,
    attention: 4,
    dashSense: 0.15,
    lapse: 0.2,
  },
  average: {
    reaction: 0.3,
    think: 0.16,
    speed: 240,
    horizon: 0.75,
    misjudge: 9,
    attention: 6,
    dashSense: 0.4,
    lapse: 0.1,
  },
  skilled: {
    reaction: 0.22,
    think: 0.1,
    speed: 310,
    horizon: 1,
    misjudge: 4,
    attention: 12,
    dashSense: 0.75,
    lapse: 0.03,
  },
} as const satisfies Record<string, Skill>;
export type SkillName = keyof typeof SKILLS;

/**
 * How a new player is assumed to improve: from beginner on the first try to average on the sixth.
 * This is a guess that only a play test can confirm.
 */
export function skillOnTry(attempt: number): Skill {
  const share = Math.min(1, (attempt - 1) / 5);
  const { beginner, average } = SKILLS;
  const mix = (key: keyof Skill) => beginner[key] + (average[key] - beginner[key]) * share;
  return {
    reaction: mix('reaction'),
    think: mix('think'),
    speed: mix('speed'),
    horizon: mix('horizon'),
    misjudge: mix('misjudge'),
    attention: Math.round(mix('attention')),
    dashSense: mix('dashSense'),
    lapse: mix('lapse'),
  };
}

interface Glimpse {
  boss: Boss;
  bullets: Bullet[];
  zones: Zone[];
}

interface Point {
  x: number;
  y: number;
}

type Threat = (x: number, y: number, ahead: number) => boolean;

const DIRECTIONS = Array.from({ length: 12 }, (_, i) => {
  const angle = (i / 12) * Math.PI * 2;
  return { x: Math.cos(angle), y: Math.sin(angle) };
});
const DISTANCES = [28, 70, 130, 200];
const CHECK_EVERY = 0.05;
/** The room that everyone tries to leave around a threat. */
const MARGIN = 5;
/** Where bots like to stay when nothing is happening. */
const COMFORT_Y = 510;

export class Bot {
  private readonly skill: Skill;
  private readonly rng: Rng;
  private readonly memory: Glimpse[] = [];
  private goal = { x: 180, y: COMFORT_Y };
  private wait = 0;

  constructor(skill: Skill, seed: number) {
    this.skill = skill;
    this.rng = new Rng(seed);
  }

  /** Call once before every step of the fight. */
  decide(f: Fight): FightInput {
    this.memory.push({
      boss: { ...f.boss },
      bullets: f.bullets.map((b) => ({ ...b })),
      zones: f.zones.map((z) => ({ ...z })),
    });
    const delay = Math.round(this.skill.reaction * STEPS_PER_SECOND);
    const seen = this.memory.length > delay ? this.memory.shift() : undefined;

    let dash = false;
    this.wait -= DT;
    if (this.wait <= 0 && seen) {
      this.wait = this.skill.think * this.rng.range(0.7, 1.3);
      if (this.rng.next() >= this.skill.lapse) dash = this.plan(f, seen);
    }
    const dx = this.goal.x - f.player.x;
    const dy = this.goal.y - f.player.y;
    const distance = Math.hypot(dx, dy);
    if (distance < 3) return { moveX: 0, moveY: 0, dash };
    const move = Math.min(distance, this.skill.speed * DT);
    return { moveX: (dx / distance) * move, moveY: (dy / distance) * move, dash };
  }

  /** Picks where to go. Returns true when it wants to dash there. */
  private plan(f: Fight, seen: Glimpse): boolean {
    const { x, y } = f.player;
    const threats = this.threats(seen, x, y, f.tuning.speed);
    const options = [
      { x, y },
      { x: seen.boss.x, y: COMFORT_Y },
    ];
    for (const d of DIRECTIONS) {
      for (const distance of DISTANCES) {
        options.push({ x: x + d.x * distance, y: y + d.y * distance });
      }
    }
    const { speed } = this.skill;
    const walk = this.best(seen, options, x, y, (to) => this.safeTime(threats, x, y, to, speed, 0));
    this.goal = walk;
    if (walk.safe > 0.25 || f.player.dashCooldown > 0) return false;
    if (this.rng.next() >= this.skill.dashSense) return false;
    const landings = DIRECTIONS.map((d) => ({
      x: x + d.x * PLAYER.dashDistance,
      y: y + d.y * PLAYER.dashDistance,
    }));
    const dashSpeed = PLAYER.dashDistance / PLAYER.dashTime;
    this.goal = this.best(seen, landings, x, y, (to) =>
      this.safeTime(threats, x, y, to, dashSpeed, PLAYER.dashSafeTime),
    );
    return true;
  }

  private best(
    seen: Glimpse,
    options: Point[],
    x: number,
    y: number,
    safeTime: (to: Point) => number,
  ): Point & { safe: number } {
    const [mark] = gapsAhead(seen.zones, x, y);
    let best = { x, y, safe: 0 };
    let bestCost = Number.POSITIVE_INFINITY;
    for (const option of options) {
      const to = {
        x: Math.min(FIELD.right, Math.max(FIELD.left, option.x)),
        y: Math.min(FIELD.bottom, Math.max(FIELD.top, option.y)),
      };
      const safe = safeTime(to);
      const cost =
        (1 - safe / this.skill.horizon) * 1_000 +
        Math.max(0, Math.abs(to.x - seen.boss.x) - BOSS.radius * 0.6) * 0.9 +
        Math.abs(to.y - COMFORT_Y) * 0.3 +
        Math.hypot(to.x - x, to.y - y) * 0.15 +
        // People go where the green mark is, long before the danger arrives.
        (mark ? outsideSafeMark(mark, to) * 2 : 0) +
        this.rng.next() * 12;
      if (cost < bestCost) {
        bestCost = cost;
        best = { ...to, safe };
      }
    }
    return best;
  }

  /** Seconds until the path is hit, up to the horizon. */
  private safeTime(
    threats: Threat[],
    x: number,
    y: number,
    to: Point,
    speed: number,
    safeFor: number,
  ): number {
    const distance = Math.hypot(to.x - x, to.y - y);
    // Small steps at first: a fast bullet that touches the ship now is gone in 0.05 seconds.
    for (let t = safeFor; t < this.skill.horizon; t += t < 0.1 ? CHECK_EVERY / 3 : CHECK_EVERY) {
      const share = distance === 0 ? 0 : Math.min(1, (speed * t) / distance);
      const px = x + (to.x - x) * share;
      const py = y + (to.y - y) * share;
      if (threats.some((hits) => hits(px, py, t))) return t;
    }
    return this.skill.horizon;
  }

  /** The nearest threats, moved forward from when they were seen to now. */
  private threats(seen: Glimpse, x: number, y: number, speed: number): Threat[] {
    const late = this.skill.reaction;
    const bullets = seen.bullets
      .map((b) => ({ b, distance: Math.hypot(b.x + b.vx * late - x, b.y + b.vy * late - y) }))
      // Someone watching the screen ignores what is already flying away.
      .filter(({ b, distance }) => distance < 60 || b.vx * (x - b.x) + b.vy * (y - b.y) > 0)
      .sort((p, q) => p.distance - q.distance)
      .slice(0, this.skill.attention)
      .map(({ b }) => this.bulletThreat(b, late));
    const zones = seen.zones.map((zone): Threat => {
      // Nobody steps in at the very moment a beam goes out.
      const z = zone.live > 0 ? { ...zone, live: zone.live + 0.2 } : zone;
      const ex = this.noise() * this.skill.misjudge;
      const ey = this.noise() * this.skill.misjudge;
      return (px, py, t) =>
        warnedLane(z, px + ex, py, t + late, speed) ||
        zoneHits(z, px + ex, py + ey, t + late, MARGIN);
    });
    const { boss } = seen;
    const reach = BOSS.radius + MARGIN;
    const ram: Threat = (px, py) =>
      boss.ramming && Math.abs(px - boss.x) < reach && py > boss.y - reach;
    return [...bullets, ...zones, ram];
  }

  private bulletThreat(b: Bullet, late: number): Threat {
    const x = b.x + this.noise() * this.skill.misjudge;
    const y = b.y + this.noise() * this.skill.misjudge;
    const reach = (b.radius + PLAYER.radius + MARGIN) ** 2;
    if (b.kind !== 'bouncer') {
      return (px, py, t) => {
        const ahead = t + late;
        return (x + b.vx * ahead - px) ** 2 + (y + b.vy * ahead - py) ** 2 < reach;
      };
    }
    const { left, right, top, bottom } = BOUNCE_AREA;
    return (px, py, t) => {
      const [bx] = bounce(x, b.vx * (t + late), left + b.radius, right - b.radius);
      const [by] = bounce(y, b.vy * (t + late), top + b.radius, bottom - b.radius);
      return (bx - px) ** 2 + (by - py) ** 2 < reach;
    };
  }

  /** Roughly normal, mostly from -1 to 1. */
  private noise(): number {
    return (this.rng.next() + this.rng.next() + this.rng.next() - 1.5) * 1.2;
  }
}

/** People see that something will come down a marked lane, and roughly when it reaches them. */
function warnedLane(z: Zone, x: number, y: number, ahead: number, speed: number): boolean {
  if (z.shape !== 'lane' || Math.abs(z.x - x) >= z.half + PLAYER.radius) return false;
  const fall = z.by === 'charge' ? RAM : RAIN;
  const untilLaunch = z.launch - (z.warnTotal - z.warn);
  const arrival = untilLaunch + (y - fall.top) / (fall.speed * speed);
  // The boss stays at the bottom for a while, but bullets are gone at once.
  return ahead > arrival - 0.1 && (z.by === 'charge' || ahead < arrival + 0.1);
}

/** How far a point is outside the green mark for the next wall or ring. */
function outsideSafeMark(next: ReturnType<typeof gapsAhead>[number], to: Point): number {
  if (next.shape === 'gap') return Math.max(0, Math.abs(to.x - next.x) - next.half * 0.6);
  const angle = Math.atan2(to.y - next.y, to.x - next.x);
  const off = Math.min(...next.gaps.map((gap) => Math.abs(angleDiff(angle, gap))));
  return Math.max(0, off - next.gapHalf * 0.6) * Math.hypot(to.x - next.x, to.y - next.y);
}
