import type { ArenaId, Palette } from '@bms/shared';
import { contrast, fromHsl, toHsl } from './color.ts';
import type { Picture } from './sculpture.ts';

/** The arena goes on above and below the world, so that tall phone screens are filled. */
export const ARENA = { width: 180, height: 320, spare: 44, horizon: 100 } as const;

/** A small lamp that blinks. The view draws it over the picture. */
export interface Light {
  x: number;
  y: number;
  width: number;
  height: number;
  color: number;
  /** Seconds for one blink, and where in the blink it starts, from 0 to 1. */
  every: number;
  shift: number;
}

export interface Arena {
  picture: Picture;
  lights: Light[];
}

/** Dark shades of one hue, from the darkest to the lightest. */
type Shades = readonly [number, number, number, number, number, number];

const shades = (h: number, s: number, dim = 1): Shades => [
  fromHsl(h, s, 0.05 * dim),
  fromHsl(h, s, 0.08 * dim),
  fromHsl(h, s, 0.115 * dim),
  fromHsl(h, s * 0.95, 0.165 * dim),
  fromHsl(h, s * 0.9, 0.23 * dim),
  fromHsl(h, s * 0.8, 0.33 * dim),
];

/** Green looks much lighter than blue, so bright hues are dimmed until red stands out on them. */
function brandShades(h: number, s: number): Shades {
  let dim = 1;
  while (contrast(shades(h, s, dim)[4], DANGER) < 3.2) dim -= 0.04;
  return shades(h, s, dim);
}
const DANGER = 0xff4d5e;

const { width: W, height: H, spare: SPARE, horizon: HORIZON } = ARENA;
const TOP = -SPARE;
const BOTTOM = H + SPARE;

class Painter implements Picture {
  readonly width = W;
  readonly height = H + SPARE * 2;
  readonly pixels = new Int32Array(this.width * this.height);
  readonly lights: Light[] = [];
  /** The brand's own shades, for walls and floors. */
  readonly brand: Shades;
  /** Dim and bright versions of the accent color, for lamps and signs. */
  readonly glow: readonly [number, number, number];
  private state = 7;

  constructor(palette: Palette) {
    const base = toHsl(palette.secondary);
    const accent = toHsl(palette.accent);
    this.brand = brandShades(base.h, Math.min(base.s, 0.5));
    this.pixels.fill(this.brand[0]);
    const s = Math.min(accent.s, 0.7);
    this.glow = [fromHsl(accent.h, s, 0.2), fromHsl(accent.h, s, 0.36), fromHsl(accent.h, s, 0.56)];
  }

  /** The same arena always looks the same. */
  random(): number {
    this.state = (Math.imul(this.state, 1_103_515_245) + 12_345) & 0x7fffffff;
    return this.state / 0x7fffffff;
  }

  int(min: number, max: number): number {
    return min + Math.floor(this.random() * (max - min + 1));
  }

  dot(x: number, y: number, color: number): void {
    const px = Math.floor(x);
    const py = Math.floor(y) + SPARE;
    if (px >= 0 && px < W && py >= 0 && py < this.height) this.pixels[py * W + px] = color;
  }

  rect(x: number, y: number, w: number, h: number, color: number): void {
    for (let dy = 0; dy < h; dy++) for (let dx = 0; dx < w; dx++) this.dot(x + dx, y + dy, color);
  }

  /** A box with a light top edge and a dark lower edge. */
  slab(x: number, y: number, w: number, h: number, s: Shades, step: 1 | 2 | 3 | 4): void {
    this.rect(x, y, w, h, s[step]);
    this.rect(x, y, w, 1, s[(step + 1) as 5]);
    this.rect(x, y + h - 1, w, 1, s[(step - 1) as 0]);
  }

  disc(cx: number, cy: number, rx: number, ry: number, color: number): void {
    for (let y = Math.floor(-ry); y <= ry; y++) {
      for (let x = Math.floor(-rx); x <= rx; x++) {
        if ((x / (rx + 0.4)) ** 2 + (y / (ry + 0.4)) ** 2 <= 1) this.dot(cx + x, cy + y, color);
      }
    }
  }

  line(x1: number, y1: number, x2: number, y2: number, color: number): void {
    const count = Math.ceil(Math.max(Math.abs(x2 - x1), Math.abs(y2 - y1))) || 1;
    for (let i = 0; i <= count; i++) {
      this.dot(x1 + ((x2 - x1) * i) / count, y1 + ((y2 - y1) * i) / count, color);
    }
  }

  /** Fades one color into the next with a checked pattern. Lists the colors from top to bottom. */
  fade(top: number, bottom: number, colors: readonly number[]): void {
    const bayer = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
    for (let y = top; y < bottom; y++) {
      const at = ((y - top) / (bottom - top)) * (colors.length - 1);
      for (let x = 0; x < W; x++) {
        const limit = ((bayer[(y & 3) * 4 + (x & 3)] ?? 0) + 0.5) / 16;
        this.dot(x, y, colors[Math.floor(at) + Number(at % 1 > limit)] ?? 0);
      }
    }
  }

  light(x: number, y: number, width: number, height: number, color: number): void {
    const every = 1.6 + this.random() * 3;
    this.lights.push({ x, y, width, height, color, every, shift: this.random() });
  }
}

const office = (p: Painter): void => {
  const b = p.brand;
  const night = shades(0.6, 0.4);
  p.rect(0, TOP, W, HORIZON - TOP, b[2]);
  // Ceiling lamps
  for (const x of [22, 118]) {
    p.slab(x, -18, 40, 5, b, 4);
    p.rect(x + 3, -13, 34, 1, b[5]);
  }
  // Windows with a sleeping city behind blinds
  for (const x of [6, 66, 126]) {
    p.rect(x - 2, 2, 52, 60, b[0]);
    p.rect(x, 4, 48, 56, night[2]);
    let left = x;
    while (left < x + 48) {
      const w = Math.min(p.int(7, 12), x + 48 - left);
      const h = p.int(14, 38);
      p.rect(left, 60 - h, w, h, night[1]);
      for (let y = 62 - h; y < 57; y += 4) {
        for (let wx = left + 2; wx < left + w - 1; wx += 3) {
          if (p.random() < 0.22) p.dot(wx, y, p.glow[1]);
        }
      }
      left += w;
    }
    for (let y = 5; y < 26; y += 3) p.rect(x, y, 48, 1, b[4]);
    p.rect(x + 23, 4, 2, 56, b[1]);
    p.rect(x - 2, 60, 52, 3, b[4]);
  }
  // Desks with screens left on
  for (const x of [4, 58, 118]) {
    p.rect(x, 86, 56, 4, b[4]);
    p.rect(x + 2, 90, 52, 11, b[1]);
    p.rect(x + 8, 70, 20, 14, b[0]);
    p.rect(x + 10, 72, 16, 10, b[3]);
    for (let y = 73; y < 81; y += 2) p.rect(x + 11, y, p.int(5, 13), 1, p.glow[1]);
    p.rect(x + 16, 84, 4, 2, b[0]);
    p.light(x + 24, 83, 1, 1, p.glow[2]);
    // A pile of paper and a mug
    for (let i = 0; i < 6; i++) p.rect(x + 36 + (i % 2), 85 - i, 11, 1, i % 2 ? b[5] : b[4]);
    p.rect(x + 50, 82, 4, 4, p.glow[1]);
  }
  // Carpet tiles
  p.rect(0, HORIZON, W, BOTTOM - HORIZON, b[1]);
  for (let row = 0; row * 20 + HORIZON < BOTTOM; row++) {
    for (let col = 0; col < 9; col++) {
      const x = col * 20;
      const y = HORIZON + row * 20;
      if ((row + col) % 2 === 0) p.rect(x, y, 20, 20, b[2]);
      const mark = (row + col) % 2 === 0 ? b[1] : b[2];
      for (let i = 0; i < 9; i++) p.dot(x + p.int(1, 18), y + p.int(1, 18), mark);
    }
  }
  for (let i = 0; i < 9; i++) {
    const x = p.int(4, W - 14);
    const y = p.int(HORIZON + 14, BOTTOM - 14);
    p.rect(x, y, 8, 10, b[3]);
    for (let n = 2; n < 8; n += 2) p.rect(x + 1, y + n, 5, 1, b[2]);
  }
};

const serverRoom = (p: Painter): void => {
  const b = p.brand;
  p.rect(0, TOP, W, HORIZON - TOP, b[0]);
  // Cables under the ceiling
  for (let i = 0; i < 5; i++) {
    const sag = 6 + i * 3;
    for (let x = 0; x < W; x++) {
      p.dot(
        x,
        -24 + i * 3 + Math.sin((x / W) * Math.PI * 3 + i) ** 2 * sag,
        i % 2 ? p.glow[0] : b[4],
      );
    }
  }
  // Racks
  for (let i = 0; i < 6; i++) {
    const x = i * 30 + 1;
    p.rect(x, 0, 28, HORIZON - 2, b[3]);
    p.rect(x + 2, 3, 24, HORIZON - 9, b[1]);
    for (let y = 4; y < HORIZON - 10; y += 7) {
      p.slab(x + 3, y, 22, 6, b, 2);
      for (let v = x + 5; v < x + 16; v += 2) p.rect(v, y + 2, 1, 2, b[0]);
      const roll = p.random();
      if (roll < 0.55) p.light(x + 18, y + 2, 2, 1, roll < 0.15 ? p.glow[2] : 0x3f9f86);
      p.rect(x + 22, y + 2, 1, 1, p.glow[1]);
    }
    p.rect(x + 28, 0, 2, HORIZON, b[0]);
  }
  p.rect(0, HORIZON - 3, W, 3, b[4]);
  // Raised floor with vents and light strips
  p.rect(0, HORIZON, W, BOTTOM - HORIZON, b[1]);
  for (let y = HORIZON; y < BOTTOM; y += 30) {
    for (let x = 0; x < W; x += 30) {
      p.rect(x, y, 30, 1, b[3]);
      p.rect(x, y, 1, 30, b[3]);
      p.rect(x + 1, y + 28, 28, 2, b[0]);
      for (const [cx, cy] of [
        [3, 3],
        [26, 3],
        [3, 25],
        [26, 25],
      ] as const)
        p.dot(x + cx, y + cy, b[4]);
      if (p.random() < 0.28) {
        for (let v = 7; v < 24; v += 3) p.rect(x + v, y + 8, 1, 14, b[0]);
      }
    }
  }
  for (const x of [30, 149]) {
    p.rect(x, HORIZON, 2, BOTTOM - HORIZON, b[3]);
    for (let y = HORIZON + 6; y < BOTTOM; y += 30) p.light(x, y, 2, 7, b[4]);
  }
};

const rooftop = (p: Painter): void => {
  const b = p.brand;
  const sky = shades(0.66, 0.5);
  p.fade(TOP, HORIZON, [sky[0], sky[1], sky[2], sky[3], sky[4]]);
  for (let i = 0; i < 46; i++) {
    const color = p.random() < 0.3 ? sky[5] : sky[4];
    p.dot(p.int(0, W - 1), p.int(TOP, 50), color);
  }
  for (let i = 0; i < 6; i++) p.light(p.int(4, W - 4), p.int(-20, 40), 1, 1, 0xa9b6e8);
  // Moon
  p.disc(150, 12, 13, 13, 0x55608f);
  p.disc(150, 12, 11, 11, 0x7f8bbd);
  p.disc(146, 9, 3, 2, 0x6a76a8);
  p.disc(153, 17, 2, 2, 0x6a76a8);
  // Two rows of towers
  for (const [shade, low, high, lit] of [
    [2, 34, 62, 0.1],
    [0, 16, 44, 0.3],
  ] as const) {
    let x = -4;
    while (x < W) {
      const w = p.int(14, 27);
      const h = p.int(low, high);
      const y = HORIZON - h;
      p.rect(x, y, w, h, sky[shade]);
      p.rect(x, y, 1, h, sky[(shade + 1) as 1]);
      if (p.random() < 0.4) {
        p.rect(x + w / 2, y - 9, 1, 9, sky[shade]);
        p.light(x + w / 2, y - 10, 1, 1, 0xb04a5a);
      }
      for (let wy = y + 3; wy < HORIZON - 4; wy += 4) {
        for (let wx = x + 3; wx < x + w - 2; wx += 4) {
          if (p.random() < lit) p.rect(wx, wy, 2, 2, p.random() < 0.5 ? p.glow[1] : 0x6b5a3a);
        }
      }
      x += w + p.int(0, 2);
    }
  }
  // Edge of the roof, then gravel
  p.rect(0, HORIZON - 7, W, 9, b[4]);
  p.rect(0, HORIZON - 7, W, 2, b[5]);
  p.rect(0, HORIZON + 2, W, 4, b[0]);
  for (let x = 14; x < W; x += 30) p.rect(x, HORIZON - 5, 1, 7, b[3]);
  p.rect(0, HORIZON + 6, W, BOTTOM - HORIZON, b[1]);
  for (let i = 0; i < 900; i++) {
    p.dot(p.int(0, W - 1), p.int(HORIZON + 7, BOTTOM - 1), p.random() < 0.6 ? b[2] : b[0]);
  }
  for (let y = HORIZON + 56; y < BOTTOM; y += 64) p.rect(0, y, W, 1, b[0]);
  // Painted landing circle, vents and pipes
  for (let a = 0; a < 720; a++) {
    const angle = (a / 720) * Math.PI * 2;
    if (a % 60 < 44) {
      for (const r of [52, 53]) p.dot(90 + Math.cos(angle) * r, 226 + Math.sin(angle) * r, b[3]);
    }
  }
  for (const [x, y] of [
    [8, 128],
    [150, 288],
    [12, 300],
  ] as const) {
    p.slab(x, y, 22, 17, b, 3);
    for (let v = 3; v < 14; v += 3) p.rect(x + 3, y + v, 16, 1, b[1]);
    p.rect(x, y + 17, 22, 3, b[0]);
  }
  p.slab(168, HORIZON + 6, 5, 170, b, 3);
};

const workshop = (p: Painter): void => {
  const b = p.brand;
  const wood = shades(0.075, 0.42);
  p.rect(0, TOP, W, HORIZON - TOP, wood[2]);
  for (let y = TOP; y < HORIZON; y += 12) {
    p.rect(0, y, W, 1, wood[1]);
    for (let i = 0; i < 4; i++) p.rect(p.int(0, W), y + p.int(3, 10), p.int(6, 20), 1, wood[3]);
  }
  // Hanging lamps
  for (const x of [34, 146]) {
    p.rect(x, TOP, 1, 52, wood[0]);
    p.disc(x, 11, 9, 5, b[4]);
    p.rect(x - 9, 11, 19, 6, wood[2]);
    p.rect(x - 9, 11, 19, 1, b[5]);
    p.light(x - 3, 12, 7, 2, p.glow[2]);
  }
  // A board with tools
  p.slab(6, 26, 168, 42, b, 2);
  for (let y = 30; y < 66; y += 4) for (let x = 10; x < 172; x += 4) p.dot(x, y, b[1]);
  const metal = b[5];
  // Saw, hammers, wrenches and gears
  for (let i = 0; i < 24; i++) p.rect(14 + i, 36, 1, 10 - i / 3 + (i % 2), metal);
  p.rect(9, 34, 7, 12, p.glow[0]);
  p.rect(16, 52, 18, 3, wood[4]);
  p.rect(32, 49, 5, 9, metal);
  for (const x of [134, 142, 150]) {
    p.rect(x, 34, 2, 22, metal);
    p.disc(x + 1, 34, 3, 3, metal);
    p.dot(x + 1, 32, b[2]);
    p.dot(x, 32, b[2]);
  }
  for (const [x, y, r] of [
    [163, 38, 6],
    [160, 56, 8],
  ] as const) {
    for (let a = 0; a < 8; a++) {
      p.disc(
        x + Math.cos((a * Math.PI) / 4) * r,
        y + Math.sin((a * Math.PI) / 4) * r,
        1.5,
        1.5,
        p.glow[0],
      );
    }
    p.disc(x, y, r - 1, r - 1, p.glow[0]);
    p.disc(x, y, r / 3, r / 3, b[2]);
  }
  // Bench
  p.rect(0, 84, W, 5, wood[5]);
  p.rect(0, 89, W, 12, wood[1]);
  for (const x of [8, 60, 114, 166]) p.rect(x, 89, 6, 12, wood[3]);
  p.slab(16, 72, 22, 12, b, 3);
  p.rect(24, 70, 6, 2, b[5]);
  p.rect(132, 76, 18, 8, p.glow[0]);
  p.rect(136, 72, 10, 4, metal);
  // Floor boards with sawdust and screws
  p.rect(0, HORIZON, W, BOTTOM - HORIZON, wood[1]);
  for (let col = 0; col < 8; col++) {
    const x = col * 23;
    if (col % 2 === 0) p.rect(x, HORIZON, 22, BOTTOM - HORIZON, wood[2]);
    p.rect(x + 22, HORIZON, 1, BOTTOM - HORIZON, wood[0]);
    let y = HORIZON + p.int(8, 60);
    while (y < BOTTOM) {
      p.rect(x, y, 22, 1, wood[0]);
      p.dot(x + 2, y - 3, wood[4]);
      p.dot(x + 19, y - 3, wood[4]);
      y += p.int(50, 90);
    }
    for (let i = 0; i < 9; i++) {
      p.rect(x + p.int(2, 18), p.int(HORIZON, BOTTOM), 1, p.int(4, 14), wood[col % 2 ? 2 : 1]);
    }
  }
  for (let i = 0; i < 70; i++) p.dot(p.int(0, W), p.int(HORIZON + 4, BOTTOM), wood[3]);
};

const market = (p: Painter): void => {
  const b = p.brand;
  const dusk = shades(0.86, 0.4);
  p.fade(TOP, 60, [dusk[0], dusk[1], dusk[2], dusk[3]]);
  // Roofs of the old town
  for (let x = -8; x < W; x += 26) {
    const y = p.int(8, 22);
    p.rect(x, y, 26, 90, dusk[1]);
    for (let i = 0; i < 13; i++) p.rect(x + i, y - i / 1.6, 26 - i * 2, 1, dusk[0]);
    p.rect(x + 10, y + 7, 5, 7, p.random() < 0.6 ? p.glow[0] : dusk[0]);
  }
  // Lanterns on a string
  for (let x = 0; x < W; x++) p.dot(x, 14 + Math.sin(((x % 60) / 60) * Math.PI) * 9, dusk[5]);
  for (let x = 10; x < W; x += 20) {
    const y = 15 + Math.sin(((x % 60) / 60) * Math.PI) * 9;
    p.rect(x - 2, y, 5, 6, p.glow[1]);
    p.light(x - 1, y + 1, 3, 4, p.glow[2]);
  }
  // Stalls with striped roofs
  for (let i = 0; i < 3; i++) {
    const x = i * 61 - 1;
    p.rect(x + 3, 52, 54, 50, b[0]);
    for (let s = 0; s < 8; s++) {
      const color = s % 2 === 0 ? b[5] : i === 1 ? p.glow[1] : b[3];
      p.rect(x + s * 7.5, 44, 8, 13, color);
      p.disc(x + s * 7.5 + 3.5, 57, 3.5, 3, color);
    }
    p.rect(x, 43, 60, 2, b[4]);
    p.rect(x + 3, 60, 2, 42, b[4]);
    p.rect(x + 55, 60, 2, 42, b[4]);
    p.slab(x + 2, 80, 56, 21, b, 3);
    for (let n = 0; n < 3; n++) p.rect(x + 2, 85 + n * 5, 56, 1, b[1]);
    // Goods
    for (let g = 0; g < 6; g++) {
      const color = [p.glow[1], b[5], dusk[5]][(g + i) % 3] ?? b[5];
      p.disc(x + 9 + g * 8.5, 78, 3, 3, color);
      p.dot(x + 8 + g * 8.5, 76, p.glow[2]);
    }
  }
  // Cobblestones
  p.rect(0, HORIZON, W, BOTTOM - HORIZON, b[0]);
  for (let row = 0; row * 9 + HORIZON < BOTTOM; row++) {
    for (let x = row % 2 ? -6 : 0; x < W; x += 13) {
      const y = HORIZON + 1 + row * 9;
      const roll = p.random();
      p.rect(x, y + 1, 12, 6, roll < 0.2 ? b[3] : roll < 0.6 ? b[2] : b[1]);
      p.rect(x + 1, y, 10, 8, roll < 0.2 ? b[3] : roll < 0.6 ? b[2] : b[1]);
    }
  }
};

const voidArena = (p: Painter): void => {
  const b = p.brand;
  const deep = shades(0.74, 0.5);
  p.rect(0, TOP, W, BOTTOM - TOP, deep[0]);
  // Clouds of gas: two slow waves, shown in clean steps
  for (let y = TOP; y < BOTTOM; y++) {
    for (let x = 0; x < W; x++) {
      const n =
        Math.sin(x * 0.035 + Math.sin(y * 0.021) * 2.2) +
        Math.sin(y * 0.028 - x * 0.02 + 1.7) +
        Math.sin((x + y) * 0.05) * 0.45;
      const grain = (((x & 1) ^ (y & 1)) - 0.5) * 0.22;
      const level = n + grain;
      if (level > 1.55) p.dot(x, y, b[3]);
      else if (level > 0.95) p.dot(x, y, b[2]);
      else if (level > 0.3) p.dot(x, y, deep[1]);
    }
  }
  for (let i = 0; i < 150; i++) {
    p.dot(p.int(0, W - 1), p.int(TOP, BOTTOM), p.random() < 0.25 ? deep[5] : deep[4]);
  }
  for (let i = 0; i < 16; i++) {
    const x = p.int(6, W - 6);
    const y = p.int(TOP + 6, BOTTOM - 6);
    p.light(x, y, 1, 1, y < HORIZON ? 0xb9a8e6 : deep[4]);
  }
  // A ringed planet
  p.disc(30, 26, 15, 15, b[4]);
  p.disc(27, 23, 11, 11, b[5]);
  p.rect(18, 28, 26, 2, b[4]);
  p.rect(16, 33, 24, 1, b[3]);
  for (let a = 0; a < 200; a++) {
    const angle = (a / 200) * Math.PI * 2;
    const x = Math.cos(angle) * 25;
    const y = Math.sin(angle) * 6;
    if (y < 0 && Math.abs(x) < 14) continue;
    p.dot(30 + x, 28 + y - x * 0.25, p.glow[1]);
  }
  // Broken floor that floats away
  for (const [x, y, w] of [
    [118, 58, 44],
    [4, 84, 34],
    [140, 92, 34],
    [70, 98, 40],
  ] as const) {
    p.rect(x, y, w, 3, b[5]);
    for (let i = 0; i < w; i++) {
      const deepness = 5 + Math.sin((i / w) * Math.PI) * 11 + p.int(0, 3);
      p.rect(x + i, y + 3, 1, deepness, i % 7 < 4 ? b[3] : b[2]);
    }
  }
  for (const [x, y, w] of [
    [2, 150, 20],
    [156, 206, 22],
    [8, 274, 26],
    [146, 318, 30],
  ] as const) {
    p.rect(x, y, w, 2, b[4]);
    for (let i = 0; i < w; i++) {
      p.rect(x + i, y + 2, 1, 2 + Math.sin((i / w) * Math.PI) * 6 + p.int(0, 2), b[2]);
    }
  }
};

const ARENAS: Readonly<Record<ArenaId, (p: Painter) => void>> = {
  office,
  'server-room': serverRoom,
  rooftop,
  workshop,
  market,
  void: voidArena,
};

export function drawArena(id: ArenaId, palette: Palette): Arena {
  const painter = new Painter(palette);
  ARENAS[id](painter);
  return { picture: painter, lights: painter.lights };
}
