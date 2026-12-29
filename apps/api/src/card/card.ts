import { BOSS_SIZE, drawPortrait, EMPTY, GLYPH, type Picture, toPixelText } from '@bms/game/art';
import { drawToken } from '@bms/game/merge-art';
import {
  type BossConfig,
  gameWords,
  isMerge,
  MERGE_LEVELS,
  type MergeConfig,
  type Outcome,
  type PublicGame,
} from '@bms/shared';
import { loadMergeSet } from '@bms/shared/merge-sets';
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
const BAND = 2;
const SHADE = 3;
const BACKDROP = 4;
/** The colors of the site. The colors of the boss come after these. */
const COLORS = [0x0d1f26, 0xf1efdc, 0xffd23f, 0xb9c8c4, 0x132b34];

/** One finished fight, as anyone may see it. */
export interface CardPlay {
  outcome: Outcome;
  score: number;
  durationMs: number;
  playerName: string | null;
}

/**
 * The picture that a shared link shows, for the game or for one fight. Text the pixel font cannot
 * write is replaced. `address` is where people can play, because a posted picture has no link.
 */
export async function drawCard(
  game: PublicGame,
  address: string,
  play?: CardPlay,
): Promise<Uint8Array<ArrayBuffer>> {
  const { config } = game;
  const canvas = new PixelCanvas(WIDTH, HEIGHT);

  const palette = [...COLORS];
  canvas.rect(WINDOW, 0, WIDTH, FLOOR, BACKDROP);
  if (isMerge(config)) await drawThings(canvas, palette, config);
  else drawBoss(canvas, palette, config);

  let y = MARGIN;
  if (!game.official || game.sponsored) {
    const label = game.official ? 'SPONSORED' : 'UNOFFICIAL';
    canvas.rect(MARGIN, y, textWidth(label, 1) + 8, GLYPH.height + 6, PAPER);
    canvas.text(label, MARGIN + 4, y + 3, 1, INK);
    y += 22;
  }
  const column = WINDOW - MARGIN * 2;
  const words = gameWords(config);
  const name = toPixelText(words.name) ?? (isMerge(config) ? 'MERGE PUZZLE' : 'MYSTERY BOSS');
  const box = { x: MARGIN, y, width: column, height: 82 };
  if (play) {
    y = write(canvas, play.score.toLocaleString('en-US'), [6, 5, 4, 3], box);
    const won = play.outcome === 'win';
    const story = isMerge(config) ? mergeStory(config, play) : fightStory(name, play);
    write(canvas, story, [2, 1], { ...box, y: y + 4, height: BRANDING_Y - y - 6 });
    // A puzzle has small pictures there, so its time stands in the story.
    if (won && !isMerge(config)) {
      const time = `K.O. ${(play.durationMs / 1_000).toFixed(1)}S`;
      const width = textWidth(time, 2) + 12;
      const left = BOSS.x + (BOSS_SIZE * BOSS.cell - width) / 2;
      canvas.rect(left, FLOOR - 32, width, 26, INK);
      canvas.text(time, left + 6, FLOOR - 26, 2, PAPER);
    }
  } else {
    y = write(canvas, name, [5, 4, 3, 2], box);
    const title = { ...box, y: y + 4, height: BRANDING_Y - y - 6 };
    write(canvas, toPixelText(words.subtitle) ?? '', [2, 1], title);
  }
  if (game.showBranding) canvas.text('BEAT MY STARTUP', MARGIN, BRANDING_Y, 1, SHADE);

  canvas.rect(0, FLOOR, WIDTH, HEIGHT - FLOOR, BAND);
  const product = toPixelText(config.productName) ?? toPixelText(new URL(game.siteUrl).hostname);
  const line = { x: MARGIN, y: FLOOR + 7, width: WIDTH - MARGIN * 2, height: 18 };
  write(canvas, `CAN YOU BEAT ${product ?? 'THIS STARTUP'}?`, [2, 1], line, INK);
  write(canvas, toPixelText(address) ?? '', [2, 1], { ...line, y: FLOOR + 27 }, INK);

  return encodePng(canvas, palette, ZOOM);
}

const playerOf = ({ playerName }: CardPlay) => toPixelText(playerName ?? '') ?? 'I';

function fightStory(boss: string, play: CardPlay): string {
  const player = playerOf(play);
  if (play.outcome === 'win') return `${player} BEAT ${boss}`;
  return `${boss} BEAT ${player === 'I' ? 'ME' : player}`;
}

function mergeStory({ names }: MergeConfig, play: CardPlay): string {
  const best = toPixelText(names[MERGE_LEVELS - 1] ?? '') ?? 'THE LAST ONE';
  if (play.outcome === 'lose') return `${playerOf(play)} ALMOST MADE ${best}`;
  return `${playerOf(play)} MADE ${best} IN ${Math.round(play.durationMs / 1_000)}S`;
}

interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** Returns where the text ends. */
function write(
  canvas: PixelCanvas,
  text: string,
  scales: readonly number[],
  box: Box,
  color: number = PAPER,
): number {
  const { scale, lines } = fit(text, scales, box.width, box.height);
  lines.forEach((line, i) => {
    canvas.text(line, box.x, box.y + i * lineHeight(scale), scale, color);
  });
  return box.y + lines.length * lineHeight(scale);
}

/** The same boss as in the fight. */
function drawBoss(canvas: PixelCanvas, palette: number[], { body, palette: brand }: BossConfig) {
  stamp(canvas, palette, drawPortrait(body, brand), BOSS);
}

/** The thing that wins, above the ones it grows from. */
async function drawThings(canvas: PixelCanvas, palette: number[], config: MergeConfig) {
  const set = await loadMergeSet(config.set);
  const middle = (WINDOW + WIDTH) / 2;
  const big = drawToken(set, config.palette, MERGE_LEVELS, 29);
  stamp(canvas, palette, big, { x: middle - big.width, y: 4, cell: 2 });
  const small = [1, 2, 3, 4, 5].map((level) => drawToken(set, config.palette, level, 14));
  small.forEach((picture, i) => {
    const x = middle + (i - small.length / 2) * (picture.width + 2) + 1;
    stamp(canvas, palette, picture, { x, y: FLOOR - picture.height - 1, cell: 1 });
  });
}

interface Place {
  x: number;
  y: number;
  /** Card pixels for each pixel of the picture. */
  cell: number;
}

/** Adds the colors of the picture to the palette. */
function stamp(
  canvas: PixelCanvas,
  palette: number[],
  { width, pixels }: Picture,
  { x, y, cell }: Place,
) {
  pixels.forEach((color, i) => {
    if (color === EMPTY) return;
    let at = palette.indexOf(color);
    if (at < 0) at = palette.push(color) - 1;
    canvas.rect(x + (i % width) * cell, y + Math.floor(i / width) * cell, cell, cell, at);
  });
}
