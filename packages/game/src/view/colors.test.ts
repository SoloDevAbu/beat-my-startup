import { ARENA_IDS } from '@bms/shared';
import { expect, it } from 'vitest';
import { drawArena } from '../art/arenas.ts';
import { INK } from '../art/sculpture.ts';
import { contrast, makeTheme, SIGNAL } from './colors.ts';

const COLORS = ['#000000', '#ffffff', '#0000ff', '#ff0000', '#00ff00', '#7a5c00', '#101820'];
/** Rows of the picture where the player flies. */
const FIELD_ROWS = { from: 44 + 110, to: 44 + 306 };

it('keeps the boss readable for any brand colors', () => {
  for (const primary of COLORS) {
    for (const secondary of COLORS) {
      const { boss, bossTrim } = makeTheme({ primary, secondary, accent: primary });
      expect(contrast(boss, INK)).toBeGreaterThan(3);
      expect(contrast(bossTrim, INK)).toBeGreaterThan(3);
    }
  }
});

it('keeps dangers, warnings and the player readable on the floor of every arena', () => {
  for (const arena of ARENA_IDS) {
    for (const secondary of COLORS) {
      const { picture, lights } = drawArena(arena, {
        primary: '#ff0000',
        secondary,
        accent: '#ffffff',
      });
      const { width, pixels } = picture;
      const floor = pixels.slice(FIELD_ROWS.from * width, FIELD_ROWS.to * width);
      const lamps = lights.filter((lamp) => lamp.y > 110).map((lamp) => lamp.color);
      for (const color of new Set([...floor, ...lamps])) {
        for (const signal of [SIGNAL.danger, SIGNAL.warning, SIGNAL.player]) {
          expect(contrast(signal, color)).toBeGreaterThan(3);
        }
      }
    }
  }
});
