import { drawPortrait, EMPTY, GLYPH, toPixelText } from '@bms/game/art';
import type { BossConfig, PublicGame } from '@bms/shared';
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
/** The boss stands in a window on the right, with two card pixels for each of its own. */
const WINDOW = 230;
const BOSS = { x: 243, y: 12, cell: 2 } as const;

const INK = 0;
const PAPER = 1;
const FLAME = 2;
const SHADE = 3;
const BACKDROP = 4;
/** The colors of the boss come after these. */
const COLORS = [0x1b1a17, 0xf4e9cd, 0xb8321a, 0xd9c79c, 0x24313a];

/** The picture that a shared link shows. Text the pixel font cannot write is replaced. */
export function drawCard(game: PublicGame): Promise<Uint8Array<ArrayBuffer>> {
  const { config } = game;
  const canvas = new PixelCanvas(WIDTH, HEIGHT);

  const palette = [...COLORS];
  canvas.rect(WINDOW, 0, WIDTH, FLOOR, BACKDROP);
  drawBoss(canvas, palette, config);

  let y = MARGIN;
  if (!game.official || game.sponsored) {
    const label = game.official ? 'SPONSORED' : 'UNOFFICIAL';
    canvas.rect(MARGIN, y, textWidth(label, 1) + 8, GLYPH.height + 6, PAPER);
    canvas.text(label, MARGIN + 4, y + 3, 1, INK);
    y += 22;
  }
  const column = WINDOW - MARGIN * 2;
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

/** The same boss as in the fight. Adds its colors to the palette. */
function drawBoss(canvas: PixelCanvas, palette: number[], { body, palette: brand }: BossConfig) {
  const { width, pixels } = drawPortrait(body, brand);
  const { x, y, cell } = BOSS;
  pixels.forEach((color, i) => {
    if (color === EMPTY) return;
    let at = palette.indexOf(color);
    if (at < 0) at = palette.push(color) - 1;
    canvas.rect(x + (i % width) * cell, y + Math.floor(i / width) * cell, cell, cell, at);
  });
}
