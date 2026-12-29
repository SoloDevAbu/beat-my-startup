import type { Palette } from '@bms/shared';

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
  background: number;
  outside: number;
  line: number;
  boss: number;
  bossTrim: number;
  bossDark: number;
}

export function makeTheme(palette: Palette): Theme {
  const arena = toHsl(palette.secondary);
  const boss = toHsl(palette.primary);
  const trim = toHsl(palette.accent);
  const tint = Math.min(arena.s, 0.45);
  return {
    background: fromHsl(arena.h, tint, 0.09),
    outside: fromHsl(arena.h, tint, 0.05),
    line: fromHsl(arena.h, tint, 0.16),
    boss: readable(boss.h, boss.s, clamp(boss.l, 0.5, 0.72)),
    bossTrim: readable(trim.h, trim.s, clamp(trim.l, 0.6, 0.85)),
    bossDark: fromHsl(boss.h, Math.min(boss.s, 0.6), 0.12),
  };
}

/** Pure blue looks dark at any normal lightness, so brighten until it stands out. */
function readable(h: number, s: number, l: number): number {
  let light = l;
  while (light < 0.95 && contrast(fromHsl(h, s, light), 0x1a1a1a) < 4) light += 0.02;
  return fromHsl(h, s, light);
}

const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));

function toHsl(hex: string): { h: number; s: number; l: number } {
  const value = Number.parseInt(hex.slice(1), 16);
  const r = (value >> 16) / 255;
  const g = ((value >> 8) & 255) / 255;
  const b = (value & 255) / 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const d = max - min;
  const l = (max + min) / 2;
  if (d === 0) return { h: 0, s: 0, l };
  const s = d / (1 - Math.abs(2 * l - 1));
  let h = (r - g) / d + 4;
  if (max === r) h = ((g - b) / d + 6) % 6;
  else if (max === g) h = (b - r) / d + 2;
  return { h: h / 6, s, l };
}

function fromHsl(h: number, s: number, l: number): number {
  const a = s * Math.min(l, 1 - l);
  const channel = (n: number) => {
    const k = (n + h * 12) % 12;
    return Math.round((l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1))) * 255);
  };
  return (channel(0) << 16) | (channel(8) << 8) | channel(4);
}

/** WCAG contrast between two colors, from 1 to 21. */
export function contrast(a: number, b: number): number {
  const [low = 0, high = 0] = [luminance(a), luminance(b)].sort((x, y) => x - y);
  return (high + 0.05) / (low + 0.05);
}

function luminance(color: number): number {
  const channel = (shift: number) => {
    const c = ((color >> shift) & 255) / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * channel(16) + 0.7152 * channel(8) + 0.0722 * channel(0);
}
