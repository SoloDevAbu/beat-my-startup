import { MERGE_LEVELS, type MergeSet, type MergeStroke, type Palette } from '@bms/shared';
import { bossColors, makeRamp, readable, toHsl } from '../art/color.ts';
import { GLYPH, GLYPHS, toPixelText } from '../art/font.ts';
import { EMPTY, INK, PAPER, type Picture, type Ramp, Sculpture } from '../art/sculpture.ts';
import { radiusOf } from './sim.ts';

/** One art pixel in world units. Smaller than in the fight, because these things are small. */
export const TOKEN_PIXEL = 1.5;
/** Units from the middle of a token to its edge, for the drawings in the set files. */
const EDGE = 14;

const natural = (hue: number, s: number, l: number): Ramp => makeRamp({ h: hue / 360, s, l });
const FIXED = {
  red: natural(4, 0.8, 0.56),
  orange: natural(26, 0.9, 0.57),
  yellow: natural(46, 0.95, 0.6),
  green: natural(130, 0.45, 0.46),
  mint: natural(160, 0.65, 0.58),
  blue: natural(208, 0.7, 0.55),
  purple: natural(268, 0.5, 0.58),
  pink: natural(338, 0.75, 0.68),
  brown: natural(27, 0.45, 0.44),
  skin: natural(24, 0.55, 0.68),
  gray: natural(215, 0.12, 0.62),
  white: PAPER,
  ink: [0x0a0710, INK, 0x2b2438, 0x4a4160, 0x7a7091],
} as const satisfies Record<string, Ramp>;

type Colors = Readonly<Record<string, Ramp>>;

/** All seven tokens of a game, from the smallest to the one that wins. */
export function drawTokens(set: MergeSet, palette: Palette): Picture[] {
  return set.items.map((_, i) => drawToken(set, palette, i + 1));
}

/** One thing on its round token. `radius` is in art pixels. */
export function drawToken(
  set: MergeSet,
  palette: Palette,
  level: number,
  radius = radiusOf(level) / TOKEN_PIXEL,
): Picture {
  const picture = new Sculpture(Math.ceil(radius) * 2 + 2);
  const { main, second, trim } = bossColors(palette);
  const colors: Colors = { ...FIXED, main, second, trim };
  const [edge, face] = discOf(palette, level);
  const rim = Math.max(1.5, radius * 0.09);
  picture.ball(0, 0, radius - 0.5, radius - 0.5, edge, { flat: 2 });
  picture.ball(0, 0, radius - rim, radius - rim, face, { flat: 2, outline: false });
  // A soft light in the upper half, like on a button.
  picture.ball(0, -radius * 0.12, radius - rim * 1.6, radius * 0.78, face, {
    flat: 3,
    outline: false,
  });
  const unit = radius / EDGE;
  for (const stroke of set.items[level - 1]?.draw ?? []) paint(picture, stroke, unit, colors);
  // Nothing may stick out, because only the circle can be touched.
  picture.pixels.forEach((_, i) => {
    const x = (i % picture.width) + 0.5 - picture.width / 2;
    const y = Math.floor(i / picture.width) + 0.5 - picture.height / 2;
    if (x * x + y * y > (radius + 0.5) ** 2) picture.pixels[i] = EMPTY;
  });
  return picture;
}

/**
 * Every level has a hue of its own. They go around the color circle and end with the brand color, so
 * the level can be told by color, size and picture.
 */
function discOf(palette: Palette, level: number): [Ramp, Ramp] {
  const brand = toHsl(palette.primary);
  if (level === MERGE_LEVELS) {
    return [
      makeRamp({ h: 0.13, s: 0.95, l: 0.6 }),
      makeRamp({ h: brand.h, s: brand.s * 0.7, l: 0.3 }),
    ];
  }
  // Steps of 3 of 7 keep neighbors far apart.
  const hue = (brand.h + (((MERGE_LEVELS - level) * 3) % MERGE_LEVELS) / MERGE_LEVELS) % 1;
  const face = readable({ h: hue, s: 0.42, l: 0.46 }, 3);
  return [makeRamp({ ...face, s: 0.6, l: Math.min(0.85, face.l + 0.2) }), makeRamp(face)];
}

function paint(picture: Sculpture, stroke: MergeStroke, u: number, colors: Colors): void {
  const ramp = (name: string) => colors[name] ?? PAPER;
  const pairs = (list: readonly number[]) =>
    Array.from({ length: Math.floor(list.length / 2) }, (_, i): [number, number] => [
      (list[i * 2] ?? 0) * u,
      (list[i * 2 + 1] ?? 0) * u,
    ]);
  /** Small shapes must not fall between two pixels. */
  const thick = (value: number) => Math.max(0.75, value * u);
  switch (stroke[0]) {
    case 'block':
    case 'box': {
      const [kind, x, y, w, h, color] = stroke;
      const look = kind === 'box' ? { outline: false, flat: stroke[6] } : {};
      const [left, top] = [Math.round(x * u), Math.round(y * u)];
      const [right, bottom] = [Math.round((x + w) * u), Math.round((y + h) * u)];
      picture.block(
        left,
        top,
        Math.max(1, right - left),
        Math.max(1, bottom - top),
        ramp(color),
        look,
      );
      return;
    }
    case 'ball':
      picture.ball(
        stroke[1] * u,
        stroke[2] * u,
        thick(stroke[3]),
        thick(stroke[4]),
        ramp(stroke[5]),
      );
      return;
    case 'dot': {
      const [, x, y, rx, ry, color, flat] = stroke;
      picture.ball(x * u, y * u, thick(rx), thick(ry), ramp(color), { outline: false, flat });
      return;
    }
    case 'limb': {
      const [, x1, y1, x2, y2, r1, r2, color] = stroke;
      picture.limb([x1 * u, y1 * u], [x2 * u, y2 * u], thick(r1), thick(r2), ramp(color));
      return;
    }
    case 'poly':
      picture.poly(pairs(stroke[1]), ramp(stroke[2]));
      return;
    case 'fill':
      picture.poly(pairs(stroke[1]), ramp(stroke[2]), { outline: false, flat: stroke[3] });
      return;
    case 'line': {
      const [, x1, y1, x2, y2, color, step] = stroke;
      const width = Math.max(1, Math.round(u * 0.9));
      const off = (width - 1) / 2;
      const shade = ramp(color)[step as 0] ?? INK;
      picture.line(x1 * u - off, y1 * u - off, x2 * u - off, y2 * u - off, shade, width);
      return;
    }
    case 'text': {
      const [, text, x, y, height, color, step] = stroke;
      write(
        picture,
        text,
        x * u,
        y * u,
        (height * u) / GLYPH.height,
        ramp(color)[step as 0] ?? INK,
      );
    }
  }
}

function write(
  picture: Sculpture,
  text: string,
  x: number,
  y: number,
  size: number,
  color: number,
) {
  const letters = [...(toPixelText(text) ?? '')];
  const wide = (letters.length * GLYPH.advance - 1) * size;
  const high = GLYPH.height * size;
  // Asked for each art pixel, so that letters of any size have no holes.
  for (let py = 0; py < high; py++) {
    for (let px = 0; px < wide; px++) {
      const column = Math.floor((px + 0.5) / size);
      const rows = GLYPHS.get(letters[Math.floor(column / GLYPH.advance)] ?? '');
      if (rows?.[Math.floor((py + 0.5) / size)]?.[column % GLYPH.advance] !== '#') continue;
      picture.dot(x - wide / 2 + px, y - high / 2 + py, color);
    }
  }
}
