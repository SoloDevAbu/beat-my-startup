import { paletteSchema } from '@bms/shared';
import { describe, expect, it } from 'vitest';
import { buildPalette, parseColor, type Rgb, toHex } from './color.ts';

const hex = (text: string) => {
  const color = parseColor(text);
  return color && toHex(color);
};
const colors = (...list: string[]) => list.flatMap((text) => parseColor(text) ?? []) as Rgb[];

describe('parseColor', () => {
  it.each([
    ['#F80', '#ff8800'],
    ['#ff8800', '#ff8800'],
    ['#ff8800ff', '#ff8800'],
    ['rgb(255, 136, 0)', '#ff8800'],
    ['rgb(255 136 0 / 90%)', '#ff8800'],
    ['rgb(100% 50% 0%)', '#ff8000'],
    ['hsl(120, 100%, 25%)', '#008000'],
    ['hsl(120 100 25)', '#008000'],
    ['rgb(220 38 38/var(', '#dc2626'],
    ['hsl(-240deg 100% 25%)', '#008000'],
    ['oklch(0.628 0.2577 29.23)', '#ff0000'],
    ['oklch(62.8% 0.2577 29.23)', '#ff0000'],
  ])('reads %s', (text, expected) => {
    expect(hex(text)).toBe(expected);
  });

  it.each([
    '',
    'red',
    '#12345',
    'rgb(1,2)',
    '#ff880010',
    'rgba(255,0,0,.1)',
    'rgb(59 130 246/.5)',
    'rgb(var(--x) 1 2)',
  ])('ignores %s', (text) => {
    expect(parseColor(text)).toBeNull();
  });
});

describe('buildPalette', () => {
  it('keeps the brand color and skips greys', () => {
    const palette = buildPalette(colors('#ffffff', '#111827', '#e4572e', '#2e5be4', '#2ee45b'), 1);
    expect(palette).toEqual({ primary: '#e4572e', secondary: '#2e5be4', accent: '#2ee45b' });
  });

  it.each([
    ['one color', colors('#e4572e')],
    ['shades of one color', colors('#e4572e', '#e4672e', '#c4472e')],
    ['no usable color', colors('#fff', '#000')],
  ])('fills in the rest from %s', (_name, list) => {
    for (const seed of [0, 1, 359, 2 ** 32 - 1]) {
      const palette = paletteSchema.parse(buildPalette(list, seed));
      expect(new Set(Object.values(palette)).size).toBe(3);
      expect(buildPalette(list, seed)).toEqual(palette);
    }
  });
});
