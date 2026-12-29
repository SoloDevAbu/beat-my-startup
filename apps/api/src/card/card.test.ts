import { inflateSync } from 'node:zlib';
import { GLYPHS, toPixelText } from '@bms/game/art';
import { BODY_IDS, type BossConfig, MERGE_SET_IDS, type PublicGame } from '@bms/shared';
import { DEMO_MERGES } from '@bms/shared/demo-merges';
import { sampleBoss } from '@bms/shared/testing';
import { describe, expect, it } from 'vitest';
import { fit, textWidth } from './canvas.ts';
import { type CardPlay, drawCard } from './card.ts';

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
const ADDRESS = 'bms.example/g/taskly';
const draw = async (change: Partial<PublicGame>, config: Partial<BossConfig> = {}) =>
  Buffer.from(
    await drawCard({ ...game, ...change, config: { ...sampleBoss, ...config } }, ADDRESS),
  );

describe('the preview picture', () => {
  it('is a complete PNG of the size that social networks ask for', async () => {
    const png = await draw({});
    expect(png.subarray(0, 8)).toEqual(Buffer.from('\x89PNG\r\n\x1a\n', 'latin1'));
    expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([1200, 630]);
    expect(png.length).toBeLessThan(50_000);
    const data = png.indexOf('IDAT');
    const pixels = inflateSync(png.subarray(data + 4, data + 4 + png.readUInt32BE(data - 4)));
    expect(pixels).toHaveLength((1200 + 1) * 630);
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

  it('says where to play, because a posted picture has no link', async () => {
    const elsewhere = Buffer.from(await drawCard(game, 'other.example/g/taskly'));
    expect(elsewhere).not.toEqual(await draw({}));
  });

  it('shows the result of a fight, whatever the name of the player', async () => {
    const win: CardPlay = { outcome: 'win', score: 12_480, durationMs: 32_140, playerName: null };
    const pictures = await Promise.all(
      [
        undefined,
        win,
        { ...win, score: 12_481 },
        { ...win, outcome: 'lose' as const },
        { ...win, durationMs: 599_900 },
        { ...win, playerName: 'W'.repeat(16) },
      ].map(async (play) => Buffer.from(await drawCard(game, ADDRESS, play)).toString('base64')),
    );
    expect(new Set(pictures).size).toBe(pictures.length);
    const unreadable = await drawCard(game, ADDRESS, { ...win, playerName: '日本' });
    expect(Buffer.from(unreadable).toString('base64')).toBe(pictures[1]);
  });

  it.each(MERGE_SET_IDS)('shows the things of the %s puzzle', async (id) => {
    const merge = { ...game, config: { ...DEMO_MERGES.general.config, set: id } };
    const png = Buffer.from(await drawCard(merge, ADDRESS));
    // The format allows 256 colors of three bytes.
    expect(png.readUInt32BE(png.indexOf('PLTE') - 4)).toBeLessThanOrEqual(768);
    const win: CardPlay = { outcome: 'win', score: 900, durationMs: 92_140, playerName: 'Ada' };
    const cards = [
      png,
      ...(await Promise.all(
        [win, { ...win, outcome: 'lose' as const }].map(async (play) =>
          Buffer.from(await drawCard(merge, ADDRESS, play)),
        ),
      )),
    ];
    expect(new Set(cards.map((card) => card.toString('base64'))).size).toBe(3);
  });

  it('still works when the font has none of the letters', async () => {
    const other = { bossName: '締め切り', bossTitle: '期限の番人', productName: 'タスク' };
    expect(await draw({}, other)).not.toEqual(await draw({}));
  });
});

describe('the pixel font', () => {
  it('has a complete picture for every letter', () => {
    for (const rows of GLYPHS.values()) {
      expect(rows.join('\n')).toMatch(/^(?:[.#]{5}\n){6}[.#]{5}$/);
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

  it('never cuts a long address', () => {
    const address = `beat-my-startup.example.com/g/${'x'.repeat(48)}`;
    expect(fit(address, [2, 1], 368, 18).lines.join('')).toBe(address);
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
