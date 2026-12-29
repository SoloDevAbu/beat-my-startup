import type { Palette } from '@bms/shared';

export interface Rgb {
  r: number;
  g: number;
  b: number;
}

interface Hsl {
  /** 0 to 360. */
  h: number;
  /** 0 to 1. */
  s: number;
  /** 0 to 1. */
  l: number;
}

/**
 * Matches the color forms that `parseColor` reads. Tailwind writes "rgb(220 38 38/var(--opacity))",
 * so a color may also end where a variable starts.
 */
export const COLOR_PATTERN =
  /#[0-9a-f]{3,8}\b|\b(?:rgba?|hsla?|oklch)\([^()]{5,60}(?:\)|\/\s*var\()/gi;

/** Reads hex, rgb(), hsl() and oklch(). Returns null for anything else or a see-through color. */
export function parseColor(text: string): Rgb | null {
  // An opacity that is a variable is nearly always 1.
  const value = text
    .trim()
    .toLowerCase()
    .replace(/\/\s*var\($/, ')');
  const hex = /^#([0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/.exec(value)?.[1];
  if (hex) {
    const full = hex.length <= 4 ? [...hex].map((digit) => digit + digit).join('') : hex;
    if (full.length === 8 && Number.parseInt(full.slice(6), 16) < 128) return null;
    const number = Number.parseInt(full.slice(0, 6), 16);
    return { r: number >> 16, g: (number >> 8) & 255, b: number & 255 };
  }

  const call = /^(rgb|hsl|oklch)a?\(([^()]+)\)$/.exec(value);
  if (!call) return null;
  const parts = (call[2] ?? '').split(/[\s,/]+/).filter(Boolean);
  // `scale` is what 100% means for that part.
  const read = (index: number, scale: number) => {
    const part = parts[index] ?? '';
    const number = Number.parseFloat(part);
    return part.endsWith('%') ? (number / 100) * scale : number;
  };
  // In hsl(), "50" and "50%" mean the same.
  const percent = (index: number) => Number.parseFloat(parts[index] ?? '') / 100;
  const [a, b, c] = [
    read(0, call[1] === 'rgb' ? 255 : 1),
    read(1, call[1] === 'rgb' ? 255 : call[1] === 'hsl' ? 1 : 0.4),
    read(2, call[1] === 'rgb' ? 255 : 1),
  ];
  const alpha = parts.length > 3 ? read(3, 1) : 1;
  if (![a, b, c, alpha].every(Number.isFinite) || alpha <= 0.5) return null;
  if (call[1] === 'rgb') return clampRgb(a, b, c);
  if (call[1] === 'hsl') return hslToRgb({ h: a, s: percent(1), l: percent(2) });
  return oklchToRgb(a, b, c);
}

export function toHex({ r, g, b }: Rgb): string {
  return `#${((r << 16) | (g << 8) | b).toString(16).padStart(6, '0')}`;
}

/**
 * Builds a boss palette from the colors on a site, best guess first. Missing colors are made from
 * the ones we have, or from `seed` when the site has none, so the same site always looks the same.
 */
export function buildPalette(colors: Rgb[], seed: number): Palette {
  // Greys, near-white and near-black are page backgrounds and text, not a brand.
  const vivid = colors.map(rgbToHsl).filter(({ s, l }) => s >= 0.25 && l >= 0.15 && l <= 0.88);
  const primary = vivid[0] ?? { h: seed % 360, s: 0.7, l: 0.5 };
  const others = vivid.filter((color) => hueDistance(color.h, primary.h) >= 35);
  const secondary = others[0] ?? { h: primary.h + 200, s: 0.45, l: 0.3 };
  const accent = others.find((color) => hueDistance(color.h, secondary.h) >= 35) ?? {
    h: primary.h + (hueDistance(primary.h + 45, secondary.h) >= 35 ? 45 : 120),
    s: 0.9,
    l: 0.6,
  };
  const hex = (color: Hsl) => toHex(hslToRgb(color));
  return { primary: hex(primary), secondary: hex(secondary), accent: hex(accent) };
}

function hueDistance(a: number, b: number): number {
  const distance = Math.abs(a - b) % 360;
  return Math.min(distance, 360 - distance);
}

function clampRgb(r: number, g: number, b: number): Rgb {
  const clamp = (value: number) => Math.round(Math.min(255, Math.max(0, value)));
  return { r: clamp(r), g: clamp(g), b: clamp(b) };
}

function rgbToHsl({ r, g, b }: Rgb): Hsl {
  const [red, green, blue] = [r / 255, g / 255, b / 255];
  const max = Math.max(red, green, blue);
  const min = Math.min(red, green, blue);
  const range = max - min;
  const l = (max + min) / 2;
  if (range === 0) return { h: 0, s: 0, l };
  const s = range / (1 - Math.abs(2 * l - 1));
  let h = (red - green) / range + 4;
  if (max === red) h = (green - blue) / range + 6;
  else if (max === green) h = (blue - red) / range + 2;
  return { h: (h * 60) % 360, s, l };
}

function hslToRgb({ h, s, l }: Hsl): Rgb {
  const channel = (offset: number) => {
    const k = (((offset + h / 30) % 12) + 12) % 12;
    return 255 * (l - s * Math.min(l, 1 - l) * Math.max(-1, Math.min(k - 3, 9 - k, 1)));
  };
  return clampRgb(channel(0), channel(8), channel(4));
}

/** From the CSS Color 4 specification. */
function oklchToRgb(lightness: number, chroma: number, hue: number): Rgb {
  const a = chroma * Math.cos((hue * Math.PI) / 180);
  const b = chroma * Math.sin((hue * Math.PI) / 180);
  const l = (lightness + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m = (lightness - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (lightness - 0.0894841775 * a - 1.291485548 * b) ** 3;
  const gamma = (value: number) =>
    255 * (value <= 0.0031308 ? 12.92 * value : 1.055 * value ** (1 / 2.4) - 0.055);
  return clampRgb(
    gamma(4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s),
    gamma(-1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s),
    gamma(-0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s),
  );
}
