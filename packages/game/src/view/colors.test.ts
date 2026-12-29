import { expect, it } from 'vitest';
import { contrast, makeTheme, SIGNAL } from './colors.ts';

const COLORS = ['#000000', '#ffffff', '#0000ff', '#ff0000', '#00ff00', '#7a5c00', '#101820'];

it('keeps the boss, dangers and the player readable for any brand colors', () => {
  for (const primary of COLORS) {
    for (const secondary of COLORS) {
      const theme = makeTheme({ primary, secondary, accent: primary });
      const seen = [theme.boss, theme.bossTrim, SIGNAL.danger, SIGNAL.warning, SIGNAL.player];
      for (const color of seen) {
        expect(contrast(color, theme.background)).toBeGreaterThan(3);
      }
      expect(contrast(theme.boss, theme.bossDark)).toBeGreaterThan(3);
    }
  }
});
