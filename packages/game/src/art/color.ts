import type { Palette } from '@bms/shared';
import type { Ramp } from './sculpture.ts';

export interface Hsl {
  h: number;
  s: number;
  l: number;
}

/** The brand colors, adjusted until every part of the boss can be seen on a dark arena. */
export interface BossColors {
  main: Ramp;
  second: Ramp;
  trim: Ramp;
}

export function bossColors(palette: Palette): BossColors {
  const main = toHsl(palette.primary);
  const second = toHsl(palette.secondary);
  const trim = toHsl(palette.accent);
  const colors = {
    main: { ...main, l: clamp(main.l, 0.5, 0.72) },
    // Below the main color, so that the two stay apart when a brand uses one color twice.
    second: { ...second, s: Math.min(second.s, 0.7), l: clamp(second.l, 0.3, 0.46) },
    trim: { ...trim, l: clamp(trim.l, 0.6, 0.85) },
  };
  return {
    main: makeRamp(readable(colors.main)),
    second: makeRamp(readable(colors.second, 2)),
    trim: makeRamp(readable(colors.trim)),
  };
}

/** Shadows lean to blue and lights to yellow, as in hand-made pixel art. */
export function makeRamp({ h, s, l }: Hsl): Ramp {
  const step = (light: number, lean: number) =>
    fromHsl(lerpHue(h, lean < 0 ? 0.68 : 0.14, Math.abs(lean)), s, light);
  return [
    step(l * 0.36, -0.16),
    step(l * 0.66, -0.08),
    fromHsl(h, s, l),
    step(l + (1 - l) * 0.34, 0.08),
    step(l + (1 - l) * 0.72, 0.14),
  ];
}

/** Pure blue looks dark at any normal lightness, so brighten until it stands out. */
export function readable({ h, s, l }: Hsl, wanted = 4): Hsl {
  let light = l;
  while (light < 0.95 && contrast(fromHsl(h, s, light), 0x1a1a1a) < wanted) light += 0.02;
  return { h, s, l: light };
}

/** Moves a hue by a share of the way to another one, along the shorter side of the circle. */
function lerpHue(from: number, to: number, share: number): number {
  const way = ((to - from + 1.5) % 1) - 0.5;
  return (from + way * share + 1) % 1;
}

export const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));

export function toHsl(hex: string): Hsl {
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

export function fromHsl(h: number, s: number, l: number): number {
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
