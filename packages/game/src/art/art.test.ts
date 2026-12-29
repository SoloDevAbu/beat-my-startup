import { ARENA_IDS, BODY_IDS, PROP_IDS } from '@bms/shared';
import { describe, expect, it } from 'vitest';
import { ARENA, drawArena } from './arenas.ts';
import { BOSS_SIZE, drawBody, drawPortrait } from './bosses.ts';
import { bossColors } from './color.ts';
import { toPixelText, wrapPixelText } from './font.ts';
import { drawDart, drawProp } from './props.ts';
import { EMPTY, type Picture } from './sculpture.ts';

const PALETTE = { primary: '#e4572e', secondary: '#29335c', accent: '#f3a712' };
/** The boss can be hit in a circle of 44 world units, which is 22 pixels. */
const HIT_RADIUS = 22;

const filled = (p: Picture) => p.pixels.filter((color) => color !== EMPTY).length;
/** The share of pixels that differ between two pictures. */
const difference = (a: Picture, b: Picture) =>
  a.pixels.filter((color, i) => color !== b.pixels[i]).length / a.pixels.length;

describe.each(BODY_IDS)('%s', (body) => {
  it('fills the circle where it can be hit', () => {
    const { pixels } = drawPortrait(body, PALETTE);
    let hits = 0;
    let all = 0;
    for (let y = 0; y < BOSS_SIZE; y++) {
      for (let x = 0; x < BOSS_SIZE; x++) {
        if (Math.hypot(x - BOSS_SIZE / 2, y - BOSS_SIZE / 2) > HIT_RADIUS) continue;
        all++;
        if (pixels[y * BOSS_SIZE + x] !== EMPTY) hits++;
      }
    }
    expect(hits / all).toBeGreaterThan(0.68);
  });

  it('changes with every stage, moves, and opens its mouth', () => {
    const colors = bossColors(PALETTE);
    const pose = (stage: 1 | 2 | 3, time = 0, open = false) =>
      drawBody(body, colors, { stage, time, open }).picture;
    expect(difference(pose(1), pose(2))).toBeGreaterThan(0.003);
    expect(difference(pose(2), pose(3))).toBeGreaterThan(0.003);
    expect(difference(pose(1), pose(1, 0.25))).toBeGreaterThan(0.002);
    expect(difference(pose(1), pose(1, 0, true))).toBeGreaterThan(0.003);
  });

  it('keeps its eyes inside the picture', () => {
    const { eyes } = drawBody(body, bossColors(PALETTE), { stage: 3, time: 0, open: false });
    expect(eyes.length).toBeGreaterThan(1);
    for (const { x, y } of eyes) expect(Math.hypot(x, y)).toBeLessThan(BOSS_SIZE / 2);
  });
});

it('gives every pair of bodies a different shape', () => {
  const shapes = BODY_IDS.map((body) => drawPortrait(body, PALETTE));
  shapes.forEach((a, i) => {
    for (const b of shapes.slice(i + 1)) expect(difference(a, b)).toBeGreaterThan(0.2);
  });
});

it('covers the whole screen in every arena, and draws it the same way each time', () => {
  for (const id of ARENA_IDS) {
    const { picture, lights } = drawArena(id, PALETTE);
    expect(filled(picture)).toBe(ARENA.width * (ARENA.height + ARENA.spare * 2));
    expect(lights.length).toBeGreaterThan(0);
    expect(drawArena(id, PALETTE).picture.pixels).toEqual(picture.pixels);
  }
});

it('draws every thrown thing at the same size', () => {
  for (const picture of [...PROP_IDS.map(drawProp), drawDart()]) {
    expect(picture.pixels).toHaveLength(15 * 15);
    expect(filled(picture)).toBeGreaterThan(80);
  }
});

it('writes common European punctuation in pixel letters', () => {
  expect(toPixelText('¡Hola! ¿Qué?')).toBe('HOLA! QUE?');
  expect(toPixelText('«Bon» • oui…')).toBe('"BON" - OUI...');
  expect(toPixelText('早起きの鬼')).toBeNull();
});

it('breaks text at spaces, and inside words that are too long', () => {
  expect(wrapPixelText('YOU SAID FRIDAY', 8)).toEqual(['YOU SAID', 'FRIDAY']);
  expect(wrapPixelText('ABCDEFGHIJ K', 4)).toEqual(['ABCD', 'EFGH', 'IJ K']);
  expect(wrapPixelText('ONE LINE', Number.POSITIVE_INFINITY)).toEqual(['ONE LINE']);
});
