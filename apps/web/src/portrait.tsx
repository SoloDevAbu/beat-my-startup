import { drawPortrait, EMPTY, type Picture as Pixels } from '@bms/game/art';
import type { BossConfig } from '@bms/shared';
import { useLayoutEffect, useRef } from 'react';

interface PictureProps {
  draw: () => Pixels;
  /** Everything `draw` uses. The picture is drawn again when one of these changes. */
  drawnFrom: readonly unknown[];
  className?: string;
}

/** Pixel art on the page. It only decorates, so the text next to it must say the same. */
export function Picture({ draw, drawnFrom, className }: PictureProps) {
  const ref = useRef<HTMLCanvasElement>(null);

  useLayoutEffect(() => {
    const canvas = ref.current;
    const context = canvas?.getContext('2d');
    if (!canvas || !context) return;
    const { width, height, pixels } = draw();
    canvas.width = width;
    canvas.height = height;
    const image = context.createImageData(width, height);
    const view = new DataView(image.data.buffer);
    pixels.forEach((color, i) => {
      if (color !== EMPTY) view.setUint32(i * 4, color * 256 + 255);
    });
    context.putImageData(image, 0, 0);
  }, drawnFrom);

  return (
    <span className={`portrait ${className ?? ''}`} aria-hidden="true">
      <canvas ref={ref} />
    </span>
  );
}

/** The same boss as in the fight, standing still in its brand colors. */
export function Portrait({ config, className }: { config: BossConfig; className?: string }) {
  const { body, palette } = config;
  return (
    <Picture
      draw={() => drawPortrait(body, palette)}
      drawnFrom={[body, palette]}
      {...(className && { className })}
    />
  );
}
