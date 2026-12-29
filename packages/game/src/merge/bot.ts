import type { Difficulty, MergeMove, MergeStats } from '@bms/shared';
import { STEPS_PER_SECOND } from '../sim/constants.ts';
import { Rng } from '../sim/rng.ts';
import { BOX, keepInside, MergeSim, radiusOf, sizeOf } from './sim.ts';

/** Guesses about people. Only a play test with real ones can confirm them. */
export interface MergeSkill {
  /** How often the bot drops without looking. */
  careless: number;
  /** How far off the aim is, in world units. */
  shake: number;
  /** Seconds between drops. */
  pace: number;
  /** How often it thinks a drop through. Otherwise it only looks for a match on top. */
  foresight: number;
}

export const MERGE_SKILLS = {
  random: { careless: 1, shake: 0, pace: 0.8, foresight: 0 },
  beginner: { careless: 0.35, shake: 16, pace: 1.3, foresight: 0.05 },
  average: { careless: 0.12, shake: 9, pace: 1.2, foresight: 0.4 },
  good: { careless: 0.02, shake: 4, pace: 1.1, foresight: 1 },
} as const satisfies Record<string, MergeSkill>;

const TRIED_PLACES = 28;
/** Thinking a drop through takes longer, so it tries fewer places. */
const IMAGINED_PLACES = 14;

/** Plays one whole game without drawing it. */
export function simulateMerge(
  seed: number,
  skill: MergeSkill,
  difficulty: Difficulty = 'normal',
): MergeStats & { moves: readonly MergeMove[] } {
  const sim = new MergeSim(seed, difficulty);
  const rng = new Rng(seed ^ 0x5bd1e995);
  let next = 0;
  while (!sim.outcome) {
    const drop = sim.seconds >= next;
    if (drop) next = sim.seconds + skill.pace;
    sim.step({ aim: drop ? choose(sim, skill, rng) : null, drop });
  }
  return { ...sim.stats(), moves: sim.moves };
}

export function choose(sim: MergeSim, skill: MergeSkill, rng: Rng): number {
  const radius = radiusOf(sim.hand);
  const width = BOX.right - BOX.left - radius * 2;
  if (rng.next() < skill.careless) return BOX.left + radius + rng.next() * width;
  const thinks = rng.next() < skill.foresight;
  const places = thinks ? IMAGINED_PLACES : TRIED_PLACES;
  let best = { x: 0, value: Number.NEGATIVE_INFINITY };
  for (let i = 0; i <= places; i++) {
    const x = BOX.left + radius + (width * i) / places;
    const value = thinks ? imagine(sim, x) : judge(sim, x, radius);
    if (value > best.value) best = { x, value };
  }
  return keepInside(best.x + rng.range(-skill.shake, skill.shake), radius);
}

/** Looks where something would first land there. Lower is better, and a match is best. */
function judge(sim: MergeSim, x: number, radius: number): number {
  let landing: number = BOX.floor - radius;
  let under: number | null = null;
  for (const thing of sim.things) {
    const reach = radius + sizeOf(thing);
    const dx = thing.x - x;
    if (Math.abs(dx) >= reach) continue;
    const y = thing.y - Math.sqrt(reach * reach - dx * dx);
    if (y < landing) {
      landing = y;
      under = thing.level;
    }
  }
  return landing + (under === sim.hand ? 400 : 0);
}

const IMAGINED_STEPS = 75;

/** Plays the drop on a copy and judges the box after it: few things, low, and pairs close together. */
function imagine(sim: MergeSim, x: number): number {
  const copy = sim.copy();
  copy.step({ aim: x, drop: true });
  for (let i = 0; i < IMAGINED_STEPS; i++) copy.step({ aim: null, drop: false });
  if (copy.outcome) return copy.outcome === 'win' ? 1e9 : -1e9;
  let value = 0;
  for (const [i, a] of copy.things.entries()) {
    value -= 60;
    const top = a.y - sizeOf(a);
    value -= Math.max(0, sim.line + 120 - top) * 1.5;
    for (const b of copy.things.slice(i + 1)) {
      const gap = Math.sqrt((a.x - b.x) ** 2 + (a.y - b.y) ** 2) - sizeOf(a) - sizeOf(b);
      const steps = Math.abs(a.level - b.level);
      if (steps === 0) value -= gap * 0.25;
      else if (steps === 1) value -= gap * 0.08;
    }
  }
  return value;
}

/** A player who starts as a beginner and is average from the sixth try on. */
export function mergeTriesToWin(seed: number, difficulty: Difficulty = 'normal', most = 30): number {
  const { beginner, average } = MERGE_SKILLS;
  for (let attempt = 1; attempt <= most; attempt++) {
    const share = Math.min(1, (attempt - 1) / 5);
    const mix = (key: keyof MergeSkill) => beginner[key] + (average[key] - beginner[key]) * share;
    const skill = {
      careless: mix('careless'),
      shake: mix('shake'),
      pace: mix('pace'),
      foresight: mix('foresight'),
    };
    if (simulateMerge(seed * 1_000 + attempt, skill, difficulty).outcome === 'win') return attempt;
  }
  return most + 1;
}
