import { DIFFICULTIES, MERGE_LEVELS, MERGE_SET_IDS } from '@bms/shared';
import { DEMO_MERGES } from '@bms/shared/demo-merges';
import { loadMergeSet } from '@bms/shared/merge-sets';
import { describe, expect, it } from 'vitest';
import { EMPTY } from '../art/sculpture.ts';
import { DT } from '../sim/constants.ts';
import { MERGE_SKILLS, simulateMerge } from './bot.ts';
import { BOX, MergeSim, RULES, radiusOf, replayMerge, sizeOf } from './sim.ts';
import { drawToken, drawTokens } from './tokens.ts';

const wait = (sim: MergeSim, seconds: number) => {
  for (let i = 0; i < seconds / DT; i++) sim.step({ aim: null, drop: false });
};
/** Puts something into the box. */
const place = (sim: MergeSim, level: number, x: number, y: number = BOX.floor - radiusOf(level)) =>
  sim.things.push({
    id: -sim.things.length - 1,
    level,
    x,
    y,
    vx: 0,
    vy: 0,
    age: 1,
    landed: true,
    over: 0,
  });

describe('the rules', () => {
  it('turns two equal things that touch into the next one', () => {
    const sim = new MergeSim(1, 'normal');
    place(sim, 2, 150);
    place(sim, 2, 150 + radiusOf(2) * 2 - 2);
    wait(sim, 0.1);
    expect(sim.things.map(({ level }) => level)).toEqual([3]);
    expect(sim.score).toBe(20);
    expect(sim.bestLevel).toBe(3);
  });

  it('leaves different things alone', () => {
    const sim = new MergeSim(1, 'normal');
    place(sim, 1, 150);
    place(sim, 2, 200);
    wait(sim, 0.5);
    expect(sim.things).toHaveLength(2);
  });

  it('gives more points when one merge sets off another', () => {
    const sim = new MergeSim(1, 'normal');
    const small = radiusOf(1);
    place(sim, 1, 150);
    place(sim, 1, 150, BOX.floor - small * 3);
    place(sim, 2, 150, BOX.floor - small * 4 - radiusOf(2));
    wait(sim, 1);
    expect(sim.things.map(({ level }) => level)).toEqual([3]);
    // 10 for the first, and 20 twice for the second.
    expect(sim.score).toBe(50);
  });

  it('is won with the last thing', () => {
    const sim = new MergeSim(1, 'normal');
    place(sim, MERGE_LEVELS - 1, BOX.left + 80);
    place(sim, MERGE_LEVELS - 1, BOX.left + 238);
    wait(sim, 0.1);
    expect(sim.outcome).toBe('win');
  });

  it('is lost only after something stayed above the line for a while', () => {
    const sim = new MergeSim(1, 'normal');
    // Different things on top of each other, too high for the box.
    let floor: number = BOX.floor;
    for (const level of [6, 5, 4]) {
      place(sim, level, 180, floor - radiusOf(level));
      floor -= radiusOf(level) * 2;
    }
    wait(sim, RULES.patience - 0.2);
    expect(sim.outcome).toBeNull();
    expect(sim.danger).toBeGreaterThan(0.5);
    wait(sim, 0.4);
    expect(sim.outcome).toBe('lose');
  });

  it('never throws things out of the box', () => {
    let highest: number = BOX.floor;
    for (let seed = 1; seed <= 6; seed++) {
      const { moves } = simulateMerge(seed, MERGE_SKILLS.average);
      const sim = new MergeSim(seed, 'normal');
      for (const [step, x] of moves) {
        while (sim.time < step) {
          sim.step({ aim: x, drop: sim.time === step - 1 });
          for (const thing of sim.things) highest = Math.min(highest, thing.y);
        }
      }
    }
    expect(highest).toBeGreaterThan(140);
  });

  it('keeps a pause between two drops, and ends a game that nobody plays', () => {
    const sim = new MergeSim(1, 'normal');
    sim.step({ aim: 180, drop: true });
    sim.step({ aim: 180, drop: true });
    expect(sim.drops).toBe(1);
    wait(sim, RULES.limit);
    expect(sim.outcome).toBe('lose');
  });

  it('keeps everything inside the box, and lets a full box lie still', () => {
    const sim = new MergeSim(3, 'easy');
    for (let i = 0; i < 12; i++) {
      sim.step({ aim: i % 2 ? 0 : 999, drop: true });
      wait(sim, 0.8);
    }
    wait(sim, 1);
    for (const thing of sim.things) {
      const size = sizeOf(thing);
      expect(thing.x - size).toBeGreaterThan(BOX.left - 0.5);
      expect(thing.x + size).toBeLessThan(BOX.right + 0.5);
      expect(thing.y + size).toBeLessThan(BOX.floor + 0.5);
      expect(Math.abs(thing.vx) + Math.abs(thing.vy)).toBeLessThan(40);
    }
  });
});

describe('replays', () => {
  const { moves, ...stats } = simulateMerge(11, MERGE_SKILLS.average);

  it.each(DIFFICULTIES)('come to the same result when it is %s', (difficulty) => {
    for (let seed = 1; seed <= 8; seed++) {
      const { moves: played, ...result } = simulateMerge(seed, MERGE_SKILLS.average, difficulty);
      expect(replayMerge(seed, difficulty, played)).toEqual(result);
    }
  });

  it('do not believe moves that the game does not allow', () => {
    const [first, second, ...rest] = moves;
    if (!first || !second) throw new Error('No moves');
    // Too fast, in the wrong order, outside the box, between two places, and after the end.
    expect(replayMerge(11, 'normal', [first, [first[0] + 1, second[1]], ...rest])).toBeNull();
    expect(replayMerge(11, 'normal', [second, first, ...rest])).toBeNull();
    expect(replayMerge(11, 'normal', [[first[0], 5], second, ...rest])).toBeNull();
    expect(replayMerge(11, 'normal', [[first[0], first[1] + 0.5], second, ...rest])).toBeNull();
    expect(replayMerge(11, 'normal', [...moves, [100_000, 180]])).toBeNull();
    expect(replayMerge(11, 'normal', [[Number.NaN, 180]])).toBeNull();
    expect(replayMerge(11, 'normal', [[2.5, 180]])).toBeNull();
    expect(replayMerge(11, 'normal', [first], 60_000)).toBeNull();
  });

  it('come to another result with another start', () => {
    expect(replayMerge(12, 'normal', moves)).not.toEqual(stats);
  });
});

it('rewards thinking: careful simulated players win much more often than random ones', () => {
  const wins = (skill: keyof typeof MERGE_SKILLS) =>
    Array.from({ length: 24 }, (_, i) => simulateMerge(i + 1, MERGE_SKILLS[skill])).filter(
      ({ outcome }) => outcome === 'win',
    ).length;
  expect(wins('good')).toBeGreaterThan(wins('random') + 7);
});

describe.each(MERGE_SET_IDS)('the pictures of %s', (id) => {
  const { palette } = DEMO_MERGES.general.config;
  const palettes = [palette, DEMO_MERGES.music.config.palette, DEMO_MERGES.ai.config.palette];

  it.each(palettes)('fit on their tokens and can be told apart in $primary', async (palette) => {
    const set = await loadMergeSet(id);
    // All in the same size here, so that size does not count as a difference.
    const pictures = set.items.map((_, i) => drawToken(set, palette, i + 1, 24));
    const blank = { ...set, items: set.items.map((item) => ({ ...item, draw: [] })) };
    for (const [i, picture] of pictures.entries()) {
      const empty = drawToken(blank, palette, i + 1, 24);
      const drawn = picture.pixels.filter((color, at) => color !== empty.pixels[at]).length;
      const all = picture.pixels.filter((color) => color !== EMPTY).length;
      expect(drawn / all, set.items[i]?.name).toBeGreaterThan(0.12);
      for (const other of pictures.slice(i + 1)) {
        const same = picture.pixels.filter((color, at) => color === other.pixels[at]).length;
        expect(1 - same / picture.pixels.length, set.items[i]?.name).toBeGreaterThan(0.3);
      }
    }
  });

  it('grow with every level', async () => {
    const sizes = drawTokens(await loadMergeSet(id), palette).map(({ width }) => width);
    expect([...sizes].sort((a, b) => a - b)).toEqual(sizes);
    expect(new Set(sizes).size).toBe(MERGE_LEVELS);
  });
});

it('gives any win more points than any loss', () => {
  const games = Array.from({ length: 12 }, (_, seed) => simulateMerge(seed, MERGE_SKILLS.average));
  const scores = (outcome: string) =>
    games.filter((game) => game.outcome === outcome).map(({ score }) => score);
  expect(scores('win').length).toBeGreaterThan(0);
  expect(scores('lose').length).toBeGreaterThan(0);
  expect(Math.min(...scores('win'))).toBeGreaterThan(Math.max(...scores('lose')));
  expect(Math.max(...scores('lose'))).toBeLessThan(10_000);
});
