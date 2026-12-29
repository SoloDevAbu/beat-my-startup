import type { BodyId } from '@bms/shared';
import * as Phaser from 'phaser';
import { drawBody, type Eye } from '../art/bosses.ts';
import type { BossColors } from '../art/color.ts';
import { EMPTY, type Picture } from '../art/sculpture.ts';

/** Every art pixel is this many world units wide. */
export const PIXEL = 2;

/** Puts a picture on the graphics card, with hard pixel edges. */
export function addPicture(textures: Phaser.Textures.TextureManager, key: string, p: Picture) {
  const texture = textures.createCanvas(key, p.width, p.height);
  if (!texture) throw new Error(`Could not make the picture "${key}"`);
  const image = texture.context.createImageData(p.width, p.height);
  p.pixels.forEach((color, i) => {
    if (color === EMPTY) return;
    image.data.set([color >> 16, (color >> 8) & 255, color & 255, 255], i * 4);
  });
  texture.context.putImageData(image, 0, 0);
  texture.refresh();
  texture.setFilter(Phaser.Textures.FilterMode.NEAREST);
  return texture;
}

/** Pictures in the idle loop of a boss. */
const LOOP = 6;

export interface BossFrame {
  key: string;
  eyes: readonly Eye[];
}

/**
 * The pictures of one boss. Each is drawn when it is first needed. `prepare` draws one that is
 * still missing, so that a new stage never has to draw many at once.
 */
export class BossFrames {
  private readonly frames = new Map<string, BossFrame>();
  private readonly textures: Phaser.Textures.TextureManager;
  private readonly body: BodyId;
  private readonly colors: BossColors;
  private readonly missing: (() => void)[] = [];

  constructor(textures: Phaser.Textures.TextureManager, body: BodyId, colors: BossColors) {
    this.textures = textures;
    this.body = body;
    this.colors = colors;
    for (const stage of [1, 2, 3] as const) {
      for (const open of [false, true]) {
        for (let i = 0; i < LOOP; i++) this.missing.push(() => this.get(stage, open, i / LOOP));
      }
    }
  }

  get(stage: 1 | 2 | 3, open: boolean, time: number): BossFrame {
    const index = Math.floor((time % 1) * LOOP + 1e-6);
    const key = `boss-${stage}-${open ? 'open' : 'shut'}-${index}`;
    let frame = this.frames.get(key);
    if (!frame) {
      const { picture, eyes } = drawBody(this.body, this.colors, {
        stage,
        open,
        time: index / LOOP,
      });
      addPicture(this.textures, key, picture);
      frame = { key, eyes };
      this.frames.set(key, frame);
    }
    return frame;
  }

  prepare(): void {
    this.missing.shift()?.();
  }
}
