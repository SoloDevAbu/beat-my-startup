import { GLYPH, GLYPHS } from '@bms/game/art';

/** A small picture made of palette numbers. Drawing outside of it does nothing. */
export class PixelCanvas {
  readonly pixels: Uint8Array;
  readonly width: number;
  readonly height: number;

  constructor(width: number, height: number) {
    this.width = width;
    this.height = height;
    this.pixels = new Uint8Array(width * height);
  }

  rect(x: number, y: number, width: number, height: number, color: number): void {
    const left = Math.max(0, x);
    const right = Math.min(this.width, x + width);
    for (let row = Math.max(0, y); row < Math.min(this.height, y + height); row++) {
      if (right > left) this.pixels.fill(color, row * this.width + left, row * this.width + right);
    }
  }

  /** `text` must come from `toPixelText`. */
  text(text: string, x: number, y: number, scale: number, color: number): void {
    [...text].forEach((letter, i) => {
      GLYPHS.get(letter)?.forEach((row, dy) => {
        for (let dx = 0; dx < GLYPH.width; dx++) {
          if (row[dx] !== '#') continue;
          const left = x + (i * GLYPH.advance + dx) * scale;
          this.rect(left, y + dy * scale, scale, scale, color);
        }
      });
    });
  }
}

export const textWidth = (text: string, scale: number) =>
  text.length * GLYPH.advance * scale - scale;

/** Height of one line, with the space below it. */
export const lineHeight = (scale: number) => (GLYPH.height + 2) * scale;

/** The largest text that fits in a box, broken at spaces. Text that never fits is cut short. */
export function fit(text: string, scales: readonly number[], width: number, height: number) {
  const smallest = Math.min(...scales);
  for (const scale of scales) {
    const letters = Math.floor((width + scale) / (GLYPH.advance * scale));
    const maxLines = Math.floor(height / lineHeight(scale));
    let words = text.split(' ');
    if (scale === smallest) words = words.flatMap((word) => cut(word, letters));
    if (words.some((word) => word.length > letters)) continue;

    const lines: string[] = [];
    for (const word of words) {
      const longer = `${lines.at(-1) ?? ''} ${word}`;
      if (lines.length > 0 && longer.length <= letters) lines[lines.length - 1] = longer;
      else lines.push(word);
    }
    if (lines.length <= maxLines) return { scale, lines };
    if (scale === smallest) return { scale, lines: lines.slice(0, maxLines) };
  }
  return { scale: smallest, lines: [] };
}

const cut = (word: string, size: number) =>
  Array.from({ length: Math.ceil(word.length / size) }, (_, i) =>
    word.slice(i * size, (i + 1) * size),
  );
