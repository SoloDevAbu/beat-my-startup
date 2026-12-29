import * as Phaser from 'phaser';
import { GLYPH, GLYPHS, toPixelText } from '../art/font.ts';
import { INK } from '../art/sculpture.ts';

const FONT = 'pixels';
const CELL = { width: GLYPH.width + 2, height: GLYPH.height + 2 };
const PER_ROW = 16;
/** Height of one pixel letter in the size that `size` counts in. */
const SYSTEM_FONT = 'ui-monospace, Menlo, Consolas, monospace';

/** Loads our pixel letters, each with an ink line around it. */
export function makePixelFont(scene: Phaser.Scene): void {
  if (scene.cache.bitmapFont.has(FONT)) return;
  const letters = [...GLYPHS.keys()];
  const width = PER_ROW * CELL.width;
  const height = Math.ceil(letters.length / PER_ROW) * CELL.height;
  const texture = scene.textures.createCanvas(FONT, width, height);
  if (!texture) throw new Error('Could not make the font');
  const { context } = texture;
  letters.forEach((letter, i) => {
    const left = (i % PER_ROW) * CELL.width;
    const top = Math.floor(i / PER_ROW) * CELL.height;
    const rows = GLYPHS.get(letter) ?? [];
    for (const [grow, color] of [
      [1, `#${INK.toString(16).padStart(6, '0')}`],
      [0, '#fff'],
    ] as const) {
      context.fillStyle = color;
      rows.forEach((row, y) => {
        [...row].forEach((dot, x) => {
          const size = 1 + grow * 2;
          if (dot === '#') context.fillRect(left + 1 + x - grow, top + 1 + y - grow, size, size);
        });
      });
    }
  });
  texture.refresh();
  texture.setFilter(Phaser.Textures.FilterMode.NEAREST);
  const data = Phaser.GameObjects.RetroFont.Parse(scene, {
    image: FONT,
    width: CELL.width,
    height: CELL.height,
    chars: letters.join(''),
    charsPerRow: PER_ROW,
    'offset.x': 0,
    'offset.y': 0,
    'spacing.x': 0,
    'spacing.y': 0,
    lineSpacing: 2,
  });
  scene.cache.bitmapFont.add(FONT, data);
}

/**
 * Text in our own pixel letters. Languages that the pixel font cannot write use the system font, so
 * a boss with a Japanese name still has one.
 */
export class Label {
  private readonly pixels: Phaser.GameObjects.BitmapText;
  private readonly system: Phaser.GameObjects.Text;
  private text = '';
  private usesPixels = true;

  /** `pixel` is the size of one letter pixel in world units. */
  constructor(
    scene: Phaser.Scene,
    options: { x: number; y: number; pixel: number; color: number; depth: number; width?: number },
    originX = 0.5,
  ) {
    const { x, y, pixel, color, depth, width = 330 } = options;
    this.pixels = scene.add
      .bitmapText(x, y, FONT, '', CELL.height * pixel, 1)
      .setLetterSpacing(-1)
      .setMaxWidth(width)
      .setTint(color);
    this.system = scene.add
      .text(x, y, '', {
        fontFamily: SYSTEM_FONT,
        fontSize: `${pixel * 8}px`,
        fontStyle: 'bold',
        color: `#${color.toString(16).padStart(6, '0')}`,
        align: 'center',
        stroke: '#0a0a0a',
        strokeThickness: 4,
      })
      .setWordWrapWidth(width);
    for (const part of [this.pixels, this.system]) {
      part.setOrigin(originX, 0).setDepth(depth).setVisible(false);
    }
  }

  setText(text: string): this {
    if (text === this.text) return this;
    this.text = text;
    // Line breaks are ours, so they stay.
    const lines = text.split('\n').map(toPixelText);
    this.usesPixels = lines.every((line) => line !== null);
    if (this.usesPixels) this.pixels.setText(lines.join('\n'));
    else this.system.setText(text);
    return this;
  }

  setVisible(visible: boolean): this {
    this.pixels.setVisible(visible && this.usesPixels);
    this.system.setVisible(visible && !this.usesPixels);
    return this;
  }

  setY(y: number): this {
    this.pixels.setY(y);
    this.system.setY(y);
    return this;
  }

  get y(): number {
    return this.pixels.y;
  }

  get height(): number {
    return this.usesPixels ? this.pixels.height : this.system.height;
  }

  setZoom(zoom: number): void {
    this.system.setResolution(Math.max(1, Math.ceil(zoom)));
  }
}
