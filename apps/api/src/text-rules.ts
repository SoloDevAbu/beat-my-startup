import { findOwnNames, isHostile, isSafeText } from '@bms/ai';
import type { games } from '@bms/db';
import { type GameConfig, isMerge } from '@bms/shared';
import type { Context } from 'hono';
import { fail } from './context.ts';

/** Every text of a game that players see. */
export function textsOf(config: GameConfig): string[] {
  const { productName, introLine } = config;
  if (isMerge(config)) {
    return [productName, introLine, config.winLine, config.loseLine, ...config.names];
  }
  return [
    productName,
    introLine,
    config.bossName,
    config.bossTitle,
    config.enrageLine,
    config.defeatLine,
    config.victoryLine,
    ...config.taunts,
    ...config.attacks.map((attack) => attack.label),
  ];
}

/** The first new text that fails the filter. Text that was already there is not checked again. */
export function findUnsafeText(
  { config, siteKey }: Pick<typeof games.$inferSelect, 'config' | 'siteKey'>,
  next: string[],
): string | undefined {
  const before = new Set(textsOf(config));
  const { allowed } = findOwnNames({ productName: config.productName, key: siteKey });
  return next.find((text) => !before.has(text) && (isHostile(text) || !isSafeText(text, allowed)));
}

export const refuseText = (c: Context, text: string) =>
  fail(
    c,
    400,
    'invalid-request',
    `Please change “${text}”. Texts can't use insults, adult or political words, or links.`,
  );
