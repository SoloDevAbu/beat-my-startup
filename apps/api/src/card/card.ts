import { GLYPH, toPixelText } from '@bms/game/art';
import type { PublicGame } from '@bms/shared';
import { SPRITES } from '@bms/shared/sprites';
import { fit, lineHeight, PixelCanvas, textWidth } from './canvas.ts';
import { encodePng } from './png.ts';

/** The size that social networks ask for. */
export const CARD_SIZE = { width: 1200, height: 630 } as const;

const ZOOM = 3;
const WIDTH = CARD_SIZE.width / ZOOM;
const HEIGHT = CARD_SIZE.height / ZOOM;
const MARGIN = 16;
const FLOOR = 162;
const BRANDING_Y = FLOOR - 14;
const SPRITE = { x: 238, y: 18, cell: 9 } as const;

const INK = 0;
const PAPER = 1;
const FLAME = 2;
const SHADE = 3;
const PRIMARY = 4;
const SECONDARY = 5;
const ACCENT = 6;
const SPRITE_COLORS: Readonly<Record<string, number>> = {
  p: PRIMARY,
  s: SECONDARY,
  a: ACCENT,
  k: INK,
  w: PAPER,
};

/** The picture that a shared link shows. Text the pixel font cannot write is replaced. */
export function drawCard(game: PublicGame): Promise<Uint8Array<ArrayBuffer>> {
  const { config } = game;
  const canvas = new PixelCanvas(WIDTH, HEIGHT);

  // Colors that are alike would hide the boss, so it stands in a light window with an ink outline.
  canvas.rect(SPRITE.x - 8, 0, WIDTH, FLOOR, SHADE);
  drawBoss(canvas, SPRITES[config.body]);

  let y = MARGIN;
  if (!game.official || game.sponsored) {
    const label = game.official ? 'SPONSORED' : 'UNOFFICIAL';
    canvas.rect(MARGIN, y, textWidth(label, 1) + 8, GLYPH.height + 6, PAPER);
    canvas.text(label, MARGIN + 4, y + 3, 1, INK);
    y += 22;
  }
  const column = SPRITE.x - 8 - MARGIN * 2;
  y = write(canvas, toPixelText(config.bossName) ?? 'MYSTERY BOSS', [5, 4, 3, 2], {
    x: MARGIN,
    y,
    width: column,
    height: 82,
  });
  const title = { x: MARGIN, y: y + 4, width: column, height: BRANDING_Y - y - 6 };
  write(canvas, toPixelText(config.bossTitle) ?? '', [2, 1], title);
  if (game.showBranding) canvas.text('BEAT MY STARTUP', MARGIN, BRANDING_Y, 1, SHADE);

  canvas.rect(0, FLOOR, WIDTH, HEIGHT - FLOOR, FLAME);
  const product = toPixelText(config.productName) ?? toPixelText(new URL(game.siteUrl).hostname);
  const call = { x: MARGIN, y: FLOOR + 9, width: WIDTH - MARGIN * 2, height: 36 };
  write(canvas, `CAN YOU BEAT ${product ?? 'THIS STARTUP'}?`, [3, 2, 1], call);

  const { primary, secondary, accent } = config.palette;
  const palette = ['#1b1a17', '#f4e9cd', '#b8321a', '#d9c79c', primary, secondary, accent];
  return encodePng(canvas, palette, ZOOM);
}

interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** Returns where the text ends. */
function write(canvas: PixelCanvas, text: string, scales: readonly number[], box: Box): number {
  const { scale, lines } = fit(text, scales, box.width, box.height);
  lines.forEach((line, i) => {
    canvas.text(line, box.x, box.y + i * lineHeight(scale), scale, PAPER);
  });
  return box.y + lines.length * lineHeight(scale);
}

function drawBoss(canvas: PixelCanvas, half: readonly string[]): void {
  const { x, y, cell } = SPRITE;
  const cells = half.flatMap((row, cy) =>
    [...row, ...[...row].reverse()].flatMap((letter, cx) => {
      const color = SPRITE_COLORS[letter];
      return color === undefined ? [] : [{ left: x + cx * cell, top: y + cy * cell, color }];
    }),
  );
  for (const { left, top } of cells) canvas.rect(left - 2, top - 2, cell + 4, cell + 4, INK);
  for (const { left, top, color } of cells) canvas.rect(left, top, cell, cell, color);
}
