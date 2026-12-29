import { type Difficulty, MERGE_LEVELS, type MergeMove, type MergeStats } from '@bms/shared';
import { DT, STEPS_PER_SECOND, WORLD } from '../sim/constants.ts';
import { Rng } from '../sim/rng.ts';

/**
 * Goes up with every change that makes the same drops end differently, so that a server does not check
 * a game with other rules than the ones it was played with.
 */
export const MERGE_RULES_VERSION = 1;

/** The box. Things pile up from `floor`. */
export const BOX = { left: 26, right: 334, floor: 606 } as const;
/** The game is lost when things stay above this. A lower line leaves less room. */
export const LINE: Readonly<Record<Difficulty, number>> = { easy: 230, normal: 260, hard: 280 };
/** Where the next thing hangs before it falls. */
export const HAND_Y = 196;

/** How big each level is, from 1 to 7. The box is just too small to be careless. */
const RADII = [22, 31, 41, 53, 66, 80, 94] as const;
export const radiusOf = (level: number): number => RADII[level - 1] ?? RADII[0];

export const RULES = {
  /** Only the first three things fall. Everything better must be made. */
  dropLevels: 3,
  /** Seconds between two drops. */
  dropWait: 0.45,
  /** Seconds that something may stay above the line. */
  patience: 2,
  /** Seconds before the warning, because many things only bounce over the line. */
  calm: 0.4,
  /** A new thing swells up instead of pushing the others away at once. */
  growTime: 0.14,
  /** Seconds. Long enough to think about every drop. A game that is still running then is lost. */
  limit: 240,
  /** Any win beats any loss, and a quick win is worth more. The rest comes from the merges. */
  winPoints: 10_000,
  pointsPerSecondLeft: 20,
} as const;

const GRAVITY = 1_700;
const SUBSTEPS = 6;
const H = DT / SUBSTEPS;
const MAX_SPEED = 1_100;
/** Merges push things up, but never out of the box. */
const MAX_RISE = 380;
/** How quickly things that touch stop sliding along each other, per second. */
const GRIP = 60;

export interface Thing {
  id: number;
  level: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  /** Seconds since it was dropped or made. */
  age: number;
  /** False until it touches something for the first time. */
  landed: boolean;
  /** Seconds that it has been above the line without a break. */
  over: number;
}

export type MergeSimEvent =
  | { type: 'drop' }
  | { type: 'land'; speed: number }
  | { type: 'merge'; level: number; x: number; y: number; points: number; chain: number }
  | { type: 'end'; outcome: MergeStats['outcome']; why: 'made-it' | 'full' | 'time' };

export interface MergeInput {
  /** Where the hand should be, or null to keep it. */
  aim: number | null;
  drop: boolean;
}

/** The size right now. */
export const sizeOf = ({ level, age }: Pick<Thing, 'level' | 'age'>): number => {
  const from = level > 1 ? radiusOf(level - 1) : radiusOf(1);
  const share = Math.min(1, age / RULES.growTime);
  return from + (radiusOf(level) - from) * share;
};

/** The rules and the physics, without any drawing. The same seed and inputs give the same game. */
export class MergeSim {
  readonly things: Thing[] = [];
  /** What hangs above the box. */
  hand: number;
  next: number;
  handX: number = WORLD.width / 2;
  /** Seconds until the hand can drop again. */
  wait = 0;
  score = 0;
  drops = 0;
  /** Steps so far. */
  time = 0;
  bestLevel = 1;
  outcome: MergeStats['outcome'] | null = null;
  /** What happened in the last step. */
  events: MergeSimEvent[] = [];
  private lastId = 0;
  /** Merges in a row without another drop. */
  private chain = 0;
  /** Equal things that touched in this step, also when they were pushed apart again. */
  private met: [Thing, Thing][] = [];
  private readonly rng: Rng;
  readonly line: number;
  /** Everything the player did. With the seed, this is the whole game. */
  readonly moves: MergeMove[] = [];

  constructor(seed: number, difficulty: Difficulty) {
    this.line = LINE[difficulty];
    this.rng = new Rng(seed);
    this.hand = 1;
    this.next = this.draw();
  }

  /** The same game at the same moment, for looking ahead. */
  copy(): MergeSim {
    const copy = new MergeSim(0, 'normal');
    Object.assign(copy, this, {
      rng: this.rng.copy(),
      events: [],
      moves: [],
      things: this.things.map((thing) => ({ ...thing })),
    });
    return copy;
  }

  get seconds(): number {
    return this.time / STEPS_PER_SECOND;
  }

  /** How close the game is to being lost, from 0 to 1. */
  get danger(): number {
    const over = Math.max(0, ...this.things.map((thing) => thing.over));
    return Math.min(1, Math.max(0, over - RULES.calm) / (RULES.patience - RULES.calm));
  }

  stats(): MergeStats {
    const { outcome, score, bestLevel, drops, seconds } = this;
    return {
      outcome: outcome ?? 'lose',
      score,
      bestLevel,
      drops,
      durationMs: Math.round(seconds * 1_000),
    };
  }

  step({ aim, drop }: MergeInput): void {
    this.events = [];
    this.met = [];
    if (this.outcome) return;
    this.time++;
    this.wait = Math.max(0, this.wait - DT);
    if (aim !== null) this.handX = aim;
    this.handX = keepInside(this.handX, radiusOf(this.hand));
    if (drop && this.wait === 0) this.drop();
    for (let i = 0; i < SUBSTEPS; i++) this.move();
    this.merge();
    this.watchLine();
    if (this.seconds >= RULES.limit) this.end('lose', 'time');
  }

  private drop(): void {
    // Whole numbers, so that a replay starts from exactly the same place.
    this.handX = Math.round(this.handX);
    this.moves.push([this.time, this.handX]);
    this.things.push(this.create(this.hand, this.handX, HAND_Y));
    this.drops++;
    this.chain = 0;
    this.wait = RULES.dropWait;
    this.hand = this.next;
    this.next = this.draw();
    this.events.push({ type: 'drop' });
  }

  private draw(): number {
    // Small things come more often.
    const roll = this.rng.next();
    if (roll < 0.45) return 1;
    return roll < 0.8 ? 2 : RULES.dropLevels;
  }

  private create(level: number, x: number, y: number): Thing {
    this.lastId++;
    return { id: this.lastId, level, x, y, vx: 0, vy: 0, age: 0, landed: false, over: 0 };
  }

  /**
   * Moves everything, pushes overlapping things apart, and takes the new speed from where they
   * ended up. Slow but steady, so a full box lies still.
   */
  private move(): void {
    const { things } = this;
    const before = things.map((thing) => {
      const from = { x: thing.x, y: thing.y };
      thing.age += H;
      thing.vy += GRAVITY * H;
      thing.x += thing.vx * H;
      thing.y += thing.vy * H;
      return from;
    });
    const sizes = things.map(sizeOf);
    const touching: [Thing, Thing][] = [];
    for (let i = 0; i < things.length; i++) {
      const a = things[i] as Thing;
      const sizeA = sizes[i] as number;
      for (let j = i + 1; j < things.length; j++) {
        const b = things[j] as Thing;
        const reach = sizeA + (sizes[j] as number);
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const square = dx * dx + dy * dy;
        if (square >= reach * reach) continue;
        const distance = Math.sqrt(square) || 0.001;
        // Two things in exactly the same place go apart to the sides.
        const nx = square > 0 ? dx / distance : 1;
        const ny = square > 0 ? dy / distance : 0;
        const weightA = radiusOf(a.level) ** 2;
        const weightB = radiusOf(b.level) ** 2;
        const push = (reach - distance) / (weightA + weightB);
        a.x -= nx * push * weightB;
        a.y -= ny * push * weightB;
        b.x += nx * push * weightA;
        b.y += ny * push * weightA;
        touching.push([a, b]);
        if (canMerge(a, b)) this.met.push([a, b]);
        this.land(a);
        this.land(b);
      }
    }
    things.forEach((thing, i) => {
      const size = sizes[i] as number;
      const onFloor = thing.y + size >= BOX.floor;
      thing.x = Math.min(BOX.right - size, Math.max(BOX.left + size, thing.x));
      if (onFloor) {
        thing.y = BOX.floor - size;
        this.land(thing);
      }
      const from = before[i] ?? thing;
      thing.vx = limit((thing.x - from.x) / H);
      thing.vy = Math.max(-MAX_RISE, limit((thing.y - from.y) / H));
      if (onFloor) thing.vx *= 1 - GRIP * H;
    });
    for (const [a, b] of touching) {
      const share = (GRIP * H) / 2;
      const vx = (b.vx - a.vx) * share;
      const vy = (b.vy - a.vy) * share;
      a.vx += vx;
      a.vy += vy;
      b.vx -= vx;
      b.vy -= vy;
    }
  }

  private land(thing: Thing): void {
    if (thing.landed) return;
    thing.landed = true;
    // A merged thing appears in the middle of others, which is not a landing.
    if (thing.age > RULES.growTime) this.events.push({ type: 'land', speed: Math.abs(thing.vy) });
  }

  private merge(): void {
    const gone = new Set<Thing>();
    const made: Thing[] = [];
    for (const [a, partner] of this.met) {
      if (gone.has(a) || gone.has(partner)) continue;
      gone.add(a).add(partner);
      const level = a.level + 1;
      const thing = this.create(level, (a.x + partner.x) / 2, (a.y + partner.y) / 2);
      thing.vx = (a.vx + partner.vx) / 2;
      thing.vy = (a.vy + partner.vy) / 2;
      made.push(thing);
      this.chain++;
      const points = 10 * 2 ** (level - 2) * this.chain;
      this.score += points;
      this.bestLevel = Math.max(this.bestLevel, level);
      this.events.push({ type: 'merge', level, x: thing.x, y: thing.y, points, chain: this.chain });
    }
    if (gone.size === 0) return;
    const kept = this.things.filter((thing) => !gone.has(thing));
    this.things.splice(0, this.things.length, ...kept, ...made);
    if (this.bestLevel === MERGE_LEVELS) this.end('win', 'made-it');
  }

  private watchLine(): void {
    for (const thing of this.things) {
      const over = thing.landed && thing.y - sizeOf(thing) < this.line;
      thing.over = over ? thing.over + DT : 0;
      if (thing.over >= RULES.patience) this.end('lose', 'full');
    }
  }

  private end(outcome: MergeStats['outcome'], why: 'made-it' | 'full' | 'time'): void {
    if (this.outcome) return;
    this.outcome = outcome;
    if (outcome === 'win') {
      const left = Math.floor(RULES.limit - this.seconds);
      this.score += RULES.winPoints + left * RULES.pointsPerSecondLeft;
    } else {
      this.score = Math.min(this.score, RULES.winPoints - 1);
    }
    this.events.push({ type: 'end', outcome, why });
  }
}

/** Each new thing is seen for a moment before it goes on, so that a chain can be followed. */
const canMerge = (a: Thing, b: Thing): boolean =>
  a.level === b.level &&
  a.level < MERGE_LEVELS &&
  a.age >= RULES.growTime &&
  b.age >= RULES.growTime;

const limit = (speed: number) => Math.min(MAX_SPEED, Math.max(-MAX_SPEED, speed));

export const keepInside = (x: number, radius: number) =>
  Math.min(BOX.right - radius, Math.max(BOX.left + radius, x));

/**
 * Plays saved moves again and returns the true result, or null when they do not fit the rules. The
 * server uses this, so a browser cannot just claim a win. It gives up when the game would last longer
 * than `maxMs`, because nobody can have played that yet.
 */
export function replayMerge(
  seed: number,
  difficulty: Difficulty,
  moves: readonly MergeMove[],
  maxMs = Number.POSITIVE_INFINITY,
): MergeStats | null {
  const sim = new MergeSim(seed, difficulty);
  for (const [step, x] of moves) {
    // Also refuses NaN and parts of steps.
    if (!Number.isInteger(step) || step <= sim.time) return null;
    while (!sim.outcome && sim.time < step - 1) sim.step(IDLE);
    if (sim.outcome) return null;
    const before = sim.drops;
    sim.step({ aim: x, drop: true });
    // Too early, or outside the box.
    if (sim.drops === before || sim.moves.at(-1)?.[1] !== x) return null;
  }
  while (!sim.outcome) {
    if (sim.seconds * 1_000 > maxMs) return null;
    sim.step(IDLE);
  }
  return sim.stats();
}

const IDLE: MergeInput = { aim: null, drop: false };
