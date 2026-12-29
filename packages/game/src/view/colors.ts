import type { Palette } from '@bms/shared';
import { type BossColors, bossColors, fromHsl, toHsl } from '../art/color.ts';

export { contrast } from '../art/color.ts';

export { SIGNAL } from './signal.ts';

export interface Theme {
  colors: BossColors;
  /** Around the fight, on screens with another shape. */
  outside: number;
  boss: number;
  bossTrim: number;
}

export function makeTheme(palette: Palette): Theme {
  const arena = toHsl(palette.secondary);
  const colors = bossColors(palette);
  return {
    colors,
    outside: fromHsl(arena.h, Math.min(arena.s, 0.45), 0.04),
    boss: colors.main[2],
    bossTrim: colors.trim[2],
  };
}
