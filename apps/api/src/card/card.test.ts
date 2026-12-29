import { inflateSync } from 'node:zlib';
import { GLYPHS, toPixelText } from '@bms/game/art';
import { BODY_IDS, type PublicGame } from '@bms/shared';
import { SPRITES } from '@bms/shared/sprites';
import { sampleBoss } from '@bms/shared/testing';
import { describe, expect, it } from 'vitest';
import { fit, textWidth } from './canvas.ts';
import { drawCard } from './card.ts';

const game: PublicGame = {
  slug: 'taskly',
  revision: 1,
  config: sampleBoss,
  siteUrl: 'https://example.com/',
  official: true,
  sponsored: false,
  showBranding: true,
  hasPrize: false,
  prizeLabel: null,
  collectsEmail: false,
};
const draw = async (change: Partial<PublicGame>, config: Partial<PublicGame['config']> = {}) =>
  Buffer.from(await drawCard({ ...game, ...change, config: { ...sampleBoss, ...config } }));

describe('the preview picture', () => {
  it('is a complete PNG of the size that social networks ask for', async () => {
    const png = await draw({});
    expect(png.subarray(0, 8)).toEqual(Buffer.from('\x89PNG\r\n\x1a\n', 'latin1'));
    expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([1200, 630]);
    expect(png.length).toBeLessThan(50_000);
    const data = png.indexOf('IDAT');
    const pixels = inflateSync(png.subarray(data + 4, data + 4 + png.readUInt32BE(data - 4)));
    expect(pixels).toHaveLength((1200 / 2 + 1) * 630);
  });

  it('changes with everything that a player must see', async () => {
    const pictures = await Promise.all([
      draw({}),
      draw({ official: false }),
      draw({ sponsored: true }),
      draw({ showBranding: false }),
      draw({}, { bossName: 'Another boss' }),
      draw({}, { productName: 'Another product' }),
      ...BODY_IDS.filter((body) => body !== sampleBoss.body).map((body) => draw({}, { body })),
    ]);
    expect(new Set(pictures.map((png) => png.toString('base64'))).size).toBe(pictures.length);
  });

  it('still works when the font has none of the letters', async () => {
    const other = { bossName: '締め切り', bossTitle: '期限の番人', productName: 'タスク' };
    expect(await draw({}, other)).not.toEqual(await draw({}));
  });
});

describe('the pixel font', () => {
  it('has a complete picture for every letter and boss', () => {
    for (const rows of GLYPHS.values()) {
      expect(rows.join('\n')).toMatch(/^(?:[.#]{5}\n){6}[.#]{5}$/);
    }
    for (const rows of Object.values(SPRITES)) {
      expect(rows.join('\n')).toMatch(/^(?:[.psakw]{8}\n){15}[.psakw]{8}$/);
    }
  });

  it.each([
    ['Crème Brûlée', 'CREME BRULEE'],
    ['Straße', 'STRASSE'],
    ['Launch 🚀 “now”', 'LAUNCH "NOW"'],
    ['Taskly™', 'TASKLY'],
    ['Þór [beta] ✓', 'THOR (BETA)'],
    ['Only €5', 'ONLY EUR 5'],
    ['Hello 日本', null],
    ['🚀', null],
  ])('writes %s as %s', (text, expected) => {
    expect(toPixelText(text)).toBe(expected);
  });

  it('keeps all text inside its box', () => {
    for (const text of ['SHORT', 'W'.repeat(48), 'A LONG NAME WITH MANY SMALL WORDS IN IT']) {
      const { lines, scale } = fit(text, [5, 3, 2], 200, 60);
      expect(lines.length).toBeGreaterThan(0);
      expect(lines.length * 9 * scale).toBeLessThanOrEqual(60);
      for (const line of lines) expect(textWidth(line, scale)).toBeLessThanOrEqual(200);
    }
  });
});
