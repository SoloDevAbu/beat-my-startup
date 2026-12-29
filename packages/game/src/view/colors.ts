import type { Palette } from '@bms/shared';
import { type BossColors, bossColors, fromHsl, toHsl } from '../art/color.ts';

export { contrast } from '../art/color.ts';

/**
 * Danger, warnings and the player always have the same colors, so every boss can be read the same
 * way. Brand colors go to the boss and the arena, and are adjusted until they can be seen.
 */
export const SIGNAL = {
  danger: 0xff4d5e,
  dangerCore: 0xfff3e2,
  warning: 0xffd23f,
  player: 0x74f2c6,
  playerDim: 0x2f7d68,
  text: 0xfff3e2,
} as const;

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
