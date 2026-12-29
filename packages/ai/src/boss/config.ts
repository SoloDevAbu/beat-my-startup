import type { BossConfig, BossDraft } from '@bms/shared';
import type { SiteFacts } from '../site/facts.ts';

/** Joins what the AI wrote with what we decide ourselves. */
export function toBossConfig(
  draft: BossDraft,
  { palette }: Pick<SiteFacts, 'palette'>,
): BossConfig {
  return { version: 1, ...draft, palette, difficulty: 'normal' };
}
