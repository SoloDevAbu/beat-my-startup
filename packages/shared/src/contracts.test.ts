import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import {
  ARENA_IDS,
  ATTACK_IDS,
  BODY_IDS,
  bossConfigSchema,
  bossDraftSchema,
  createGameSchema,
  plainText,
  playSessionClaimsSchema,
  playStatsSchema,
  playTokenSchema,
  publicGameSchema,
  slugSchema,
  TEXT_LIMITS,
} from './index.ts';
import { sampleBoss } from './testing.ts';

describe('boss config', () => {
  it('has the promised variety', () => {
    expect(BODY_IDS.length).toBeGreaterThanOrEqual(8);
    expect(ATTACK_IDS.length).toBeGreaterThanOrEqual(12);
    expect(ARENA_IDS.length).toBeGreaterThanOrEqual(6);
  });

  it('accepts a complete boss and survives a JSON round trip', () => {
    expect(bossConfigSchema.parse(JSON.parse(JSON.stringify(sampleBoss)))).toEqual(sampleBoss);
  });

  it('normalizes colors to lowercase', () => {
    const palette = { ...sampleBoss.palette, primary: '#FFAA00' };
    expect(bossConfigSchema.parse({ ...sampleBoss, palette }).palette.primary).toBe('#ffaa00');
  });

  it.each([
    ['a name that is too long', { bossName: 'x'.repeat(TEXT_LIMITS.bossName + 1) }],
    ['an empty name', { bossName: '   ' }],
    ['a line break', { introLine: 'one\ntwo' }],
    ['a line separator', { introLine: 'one\u2028two' }],
    ['a right-to-left override', { introLine: 'abc\u202edef' }],
    ['a zero-width space', { bossName: 'The\u200bDeadline' }],
    ['a name that looks blank', { bossName: '\u3164' }],
    ['stacked accents', { bossName: `a${'\u0301'.repeat(30)}` }],
    ['an unknown body', { body: 'dragon' }],
    ['a color that is not hex', { palette: { ...sampleBoss.palette, accent: 'red' } }],
    ['too few attacks', { attacks: sampleBoss.attacks.slice(0, 2) }],
    [
      'repeated attacks',
      { attacks: [...sampleBoss.attacks.slice(0, 2), { id: 'rain', label: 'Again' }] },
    ],
    ['unknown fields', { script: 'alert(1)' }],
    ['an unknown version', { version: 2 }],
  ])('rejects %s', (_name, change) => {
    expect(bossConfigSchema.safeParse({ ...sampleBoss, ...change }).success).toBe(false);
  });
});

describe('text', () => {
  it.each(['Café Naïve', 'Größe & Söhne', '日本語', 'हिन्दी', 'Tick 🕰 tock!'])(
    'accepts %s',
    (text) => {
      expect(plainText(32).parse(text)).toBe(text);
    },
  );
});

describe('boss draft', () => {
  it('converts to JSON Schema for the AI', () => {
    const schema = z.toJSONSchema(bossDraftSchema);
    expect(schema).toMatchObject({ type: 'object', additionalProperties: false });
    expect(schema.required).toContain('attacks');
    expect(schema.properties).not.toHaveProperty('palette');
  });
});

describe('play stats', () => {
  const win = {
    outcome: 'win',
    durationMs: 35_000,
    bossDamagePermille: 1_000,
    stageReached: 3,
    hitsTaken: 2,
    dashes: 9,
  };

  it('accepts a normal win and a normal loss', () => {
    expect(playStatsSchema.safeParse(win).success).toBe(true);
    const loss = { ...win, outcome: 'lose', bossDamagePermille: 400, stageReached: 2 };
    expect(playStatsSchema.safeParse(loss).success).toBe(true);
  });

  it.each([
    ['a win with boss health left', { bossDamagePermille: 999 }],
    ['a win before stage 3', { stageReached: 2 }],
    ['a loss with no boss health left', { outcome: 'lose' }],
    ['a fraction', { durationMs: 35_000.5 }],
    ['negative time', { durationMs: -1 }],
    ['a value that is not a number', { bossDamagePermille: Number.NaN }],
    ['a score sent by the browser', { score: 999_999 }],
  ])('rejects %s', (_name, change) => {
    expect(playStatsSchema.safeParse({ ...win, ...change }).success).toBe(false);
  });
});

describe('API shapes', () => {
  it('removes a prize code from a public game', () => {
    const game = {
      slug: 'taskly',
      revision: 1,
      config: sampleBoss,
      official: true,
      sponsored: false,
      showBranding: true,
      hasPrize: true,
      prizeLabel: '30% off',
      siteUrl: 'https://example.com',
      collectsEmail: true,
    };
    expect(publicGameSchema.parse({ ...game, prizeCode: 'SAVE30' })).toEqual(game);
    const siteUrl = 'javascript:alert(1)';
    expect(publicGameSchema.safeParse({ ...game, siteUrl }).success).toBe(false);
  });

  it('checks session claims', () => {
    const claims = {
      v: 1,
      sessionId: '3f0c6b0e-6f0a-4b52-9d8e-1c2d3e4f5a6b',
      gameId: '9b2d7c1a-0e4f-4a3b-8c5d-6e7f8a9b0c1d',
      revision: 1,
      seed: 0xffff_ffff,
      issuedAt: 1,
      expiresAt: 2,
    };
    expect(playSessionClaimsSchema.safeParse(claims).success).toBe(true);
    expect(playSessionClaimsSchema.safeParse({ ...claims, seed: 2 ** 32 }).success).toBe(false);
    expect(playSessionClaimsSchema.safeParse({ ...claims, admin: true }).success).toBe(false);
  });

  it('checks slugs, tokens and URLs', () => {
    expect(slugSchema.safeParse('my-startup-2').success).toBe(true);
    for (const bad of ['', '-a', 'a-', 'A', 'a/b', 'a'.repeat(49)]) {
      expect(slugSchema.safeParse(bad).success).toBe(false);
    }
    expect(playTokenSchema.safeParse('abc-_1.def').success).toBe(true);
    expect(playTokenSchema.safeParse('abc').success).toBe(false);
    expect(createGameSchema.safeParse({ url: 'https://example.com' }).success).toBe(true);
    expect(createGameSchema.safeParse({ url: 'x'.repeat(3_000) }).success).toBe(false);
  });
});
