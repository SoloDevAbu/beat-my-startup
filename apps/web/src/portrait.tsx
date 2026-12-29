import { drawPortrait, EMPTY } from '@bms/game/art';
import type { BossConfig } from '@bms/shared';
import { useLayoutEffect, useRef } from 'react';

/** The same boss as in the fight, standing still in its brand colors. */
export function Portrait({ config, className }: { config: BossConfig; className?: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const { body, palette } = config;

  useLayoutEffect(() => {
    const canvas = ref.current;
    const context = canvas?.getContext('2d');
    if (!canvas || !context) return;
    const { width, height, pixels } = drawPortrait(body, palette);
    canvas.width = width;
    canvas.height = height;
    const image = context.createImageData(width, height);
    const view = new DataView(image.data.buffer);
    pixels.forEach((color, i) => {
      if (color !== EMPTY) view.setUint32(i * 4, color * 256 + 255);
    });
    context.putImageData(image, 0, 0);
  }, [body, palette]);

  return (
    <span className={`portrait ${className ?? ''}`} aria-hidden="true">
      <canvas ref={ref} />
    </span>
  );
}
