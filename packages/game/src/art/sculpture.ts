/** One color in five steps, from shadow to shine. */
export type Ramp = readonly [number, number, number, number, number];

export interface Picture {
  width: number;
  height: number;
  /** One 0xRRGGBB number for each pixel, row by row. `EMPTY` is see-through. */
  pixels: Int32Array;
}

export const EMPTY = -1;
export const INK = 0x140f1c;
export const PAPER: Ramp = [0x8d7f86, 0xc4b5a6, 0xe9dcc3, 0xfff3e2, 0xffffff];

interface Look {
  /** Draws a one-pixel ink line around the shape. On by default. */
  outline?: boolean;
  /** Moves the shading: above 0 is lighter, below 0 darker. */
  light?: number;
  /** One flat color from the ramp instead of round shading. */
  flat?: number;
}

/** Light falls from the upper left. */
const LIGHT = { x: -0.5, y: -0.68, z: 0.54 };

/**
 * A tiny pixel-art tool. Shapes are measured from the middle of the picture and shaded in five
 * clean steps, so that everything drawn with it looks like it was made by the same hand.
 */
export class Sculpture implements Picture {
  readonly width: number;
  readonly height: number;
  readonly pixels: Int32Array;

  constructor(width: number, height = width) {
    this.width = width;
    this.height = height;
    this.pixels = new Int32Array(width * height).fill(EMPTY);
  }

  dot(x: number, y: number, color: number): void {
    const px = Math.floor(x + this.width / 2);
    const py = Math.floor(y + this.height / 2);
    if (px < 0 || py < 0 || px >= this.width || py >= this.height) return;
    this.pixels[py * this.width + px] = color;
  }

  /** A ball, or an egg when the two radii differ. */
  ball(cx: number, cy: number, rx: number, ry: number, ramp: Ramp, look: Look = {}): void {
    const inside = (x: number, y: number) => ((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2 <= 1;
    this.shape(box(cx, cy, rx, ry), inside, look, (x, y) => {
      const nx = (x - cx) / rx;
      const ny = (y - cy) / ry;
      return shade(ramp, nx, ny, look);
    });
  }

  /** A round limb that can get thinner or thicker along the way. */
  limb(
    from: readonly [number, number],
    to: readonly [number, number],
    r1: number,
    r2: number,
    ramp: Ramp,
    look: Look = {},
  ): void {
    const [ax, ay] = from;
    const dx = to[0] - ax;
    const dy = to[1] - ay;
    const length = dx * dx + dy * dy || 1;
    const nearest = (x: number, y: number) => {
      const t = Math.min(1, Math.max(0, ((x - ax) * dx + (y - ay) * dy) / length));
      return { ox: x - ax - dx * t, oy: y - ay - dy * t, r: r1 + (r2 - r1) * t };
    };
    const r = Math.max(r1, r2);
    const area = box(ax + dx / 2, ay + dy / 2, Math.abs(dx) / 2 + r, Math.abs(dy) / 2 + r);
    this.shape(
      area,
      (x, y) => {
        const { ox, oy, r: reach } = nearest(x, y);
        return ox * ox + oy * oy <= reach * reach;
      },
      look,
      (x, y) => {
        const { ox, oy, r: reach } = nearest(x, y);
        return shade(ramp, ox / reach, oy / reach, look);
      },
    );
  }

  /** Limbs in a row, for necks, tentacles and legs. */
  chain(points: readonly (readonly [number, number])[], r1: number, r2: number, ramp: Ramp) {
    const last = points.length - 1;
    const size = (i: number) => r1 + ((r2 - r1) * i) / last;
    // The outline of all parts first, so that no line cuts through a joint.
    for (let i = 0; i < last; i++) {
      const [a, b] = [points[i], points[i + 1]];
      if (a && b) this.limb(a, b, size(i) + 1, size(i + 1) + 1, FLAT_INK, SOLID);
    }
    for (let i = 0; i < last; i++) {
      const [a, b] = [points[i], points[i + 1]];
      if (a && b) this.limb(a, b, size(i), size(i + 1), ramp, { outline: false });
    }
  }

  /** A block with a light upper left edge and a dark lower right edge. */
  block(x: number, y: number, w: number, h: number, ramp: Ramp, look: Look = {}): void {
    const inside = (px: number, py: number) => px >= x && py >= y && px < x + w && py < y + h;
    this.shape({ left: x, top: y, right: x + w, bottom: y + h }, inside, look, (px, py) => {
      if (look.flat !== undefined) return ramp[clampStep(look.flat)];
      let step = 2;
      if (px < x + 1 || py < y + 1) step = 3;
      if (px >= x + w - 2 || py >= y + h - 2) step = 1;
      return ramp[clampStep(step + Math.round((look.light ?? 0) * 2))];
    });
  }

  /** A filled shape with straight sides. */
  poly(points: readonly (readonly [number, number])[], ramp: Ramp, look: Look = {}): void {
    const xs = points.map((p) => p[0]);
    const ys = points.map((p) => p[1]);
    const [left, right] = [Math.min(...xs), Math.max(...xs)];
    const [top, bottom] = [Math.min(...ys), Math.max(...ys)];
    const inside = (x: number, y: number) => {
      let odd = false;
      points.forEach(([ax, ay], i) => {
        const [bx, by] = points[(i + 1) % points.length] ?? [0, 0];
        if (ay > y !== by > y && x < ((bx - ax) * (y - ay)) / (by - ay) + ax) odd = !odd;
      });
      return odd;
    };
    this.shape({ left, top, right, bottom }, inside, look, (x, y) => {
      if (look.flat !== undefined) return ramp[clampStep(look.flat)];
      const nx = ((x - left) / (right - left || 1)) * 1.4 - 0.7;
      const ny = ((y - top) / (bottom - top || 1)) * 1.4 - 0.7;
      return shade(ramp, nx, ny, look);
    });
  }

  /** A thin line of single pixels. */
  line(x1: number, y1: number, x2: number, y2: number, color: number, thick = 1): void {
    const count = Math.ceil(Math.max(Math.abs(x2 - x1), Math.abs(y2 - y1))) || 1;
    for (let i = 0; i <= count; i++) {
      const x = x1 + ((x2 - x1) * i) / count;
      const y = y1 + ((y2 - y1) * i) / count;
      for (let a = 0; a < thick; a++) for (let b = 0; b < thick; b++) this.dot(x + a, y + b, color);
    }
  }

  /** Small details from rows of letters. Letters that are not in `colors` stay empty. */
  stamp(x: number, y: number, rows: readonly string[], colors: Readonly<Record<string, number>>) {
    rows.forEach((row, dy) => {
      [...row].forEach((letter, dx) => {
        const color = colors[letter];
        if (color !== undefined) this.dot(x + dx, y + dy, color);
      });
    });
  }

  private shape(
    area: { left: number; top: number; right: number; bottom: number },
    inside: (x: number, y: number) => boolean,
    look: Look,
    color: (x: number, y: number) => number,
  ): void {
    const outline = look.outline ?? true;
    const halfW = this.width / 2;
    const halfH = this.height / 2;
    const left = Math.max(0, Math.floor(area.left + halfW) - 1);
    const right = Math.min(this.width - 1, Math.ceil(area.right + halfW) + 1);
    const top = Math.max(0, Math.floor(area.top + halfH) - 1);
    const bottom = Math.min(this.height - 1, Math.ceil(area.bottom + halfH) + 1);
    // Asked once for each pixel, with an empty edge, because the outline looks at all neighbors.
    const across = right - left + 3;
    const mask = new Uint8Array(across * (bottom - top + 3));
    const each = (run: (at: number, x: number, y: number, m: number) => void) => {
      for (let py = top; py <= bottom; py++) {
        for (let px = left; px <= right; px++) {
          const m = (py - top + 1) * across + px - left + 1;
          run(py * this.width + px, px + 0.5 - halfW, py + 0.5 - halfH, m);
        }
      }
    };
    each((_at, x, y, m) => {
      if (inside(x, y)) mask[m] = 1;
    });
    each((at, x, y, m) => {
      if (mask[m]) this.pixels[at] = color(x, y);
      else if (outline && (mask[m - 1] || mask[m + 1] || mask[m - across] || mask[m + across])) {
        this.pixels[at] = INK;
      }
    });
  }
}

const FLAT_INK: Ramp = [INK, INK, INK, INK, INK];
const SOLID: Look = { outline: false, flat: 0 };

const clampStep = (step: number) => Math.min(4, Math.max(0, step)) as 0 | 1 | 2 | 3 | 4;

const box = (x: number, y: number, rx: number, ry: number) => ({
  left: x - rx,
  right: x + rx,
  top: y - ry,
  bottom: y + ry,
});

function shade(ramp: Ramp, nx: number, ny: number, look: Look): number {
  if (look.flat !== undefined) return ramp[clampStep(look.flat)];
  const nz = Math.sqrt(Math.max(0, 1 - nx * nx - ny * ny));
  const light = nx * LIGHT.x + ny * LIGHT.y + nz * LIGHT.z + (look.light ?? 0);
  if (light > 0.93) return ramp[4];
  if (light > 0.66) return ramp[3];
  if (light > 0.16) return ramp[2];
  if (light > -0.3) return ramp[1];
  return ramp[0];
}
