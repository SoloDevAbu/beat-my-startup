import type { PlayStats } from '@bms/shared';

/** The game ends a fight after 90 seconds. */
const FIGHT_LIMIT_MS = 90_000;

/** Any win beats any loss. A win is worth more when it is quick and clean. */
export function scoreOf(stats: PlayStats): number {
  if (stats.outcome === 'lose') return stats.bossDamagePermille * 4;
  const speed = Math.max(0, Math.round((FIGHT_LIMIT_MS - stats.durationMs) / 20));
  const clean = 500 * Math.max(0, 3 - stats.hitsTaken);
  return 5_000 + speed + clean;
}

/**
 * Wide limits around what the game allows, so that a balance change does not refuse honest players.
 * They come from `packages/game/src/sim`: at best, nonstop triple fire wins in about 11 seconds.
 */
const POSSIBLE = {
  /** Time to load the last frames and send the result. */
  slackMs: 2_000,
  maxFightMs: FIGHT_LIMIT_MS + 5_000,
  minWinMs: 10_000,
  maxDamagePermillePerSecond: 125,
  maxHitsInWin: 4,
  minMsBetweenDashes: 900,
} as const;

/** The longest that a game can have lasted when it started this long ago. */
export const longestPossible = (msSinceSessionStart: number): number =>
  msSinceSessionStart + POSSIBLE.slackMs;

/** False when the game would have ended after now, so that it was not really played. */
export const isInTime = (durationMs: number, msSinceSessionStart: number): boolean =>
  durationMs <= longestPossible(msSinceSessionStart);

/**
 * False for a result that the game cannot produce. This makes cheating harder, not impossible: a
 * browser can still send a believable lie.
 */
export function isPlausible(stats: PlayStats, msSinceSessionStart: number): boolean {
  const { durationMs, bossDamagePermille, dashes, hitsTaken, outcome } = stats;
  return (
    isInTime(durationMs, msSinceSessionStart) &&
    durationMs <= POSSIBLE.maxFightMs &&
    bossDamagePermille <= (durationMs / 1_000) * POSSIBLE.maxDamagePermillePerSecond &&
    dashes <= durationMs / POSSIBLE.minMsBetweenDashes + 1 &&
    (outcome === 'lose' || (durationMs >= POSSIBLE.minWinMs && hitsTaken <= POSSIBLE.maxHitsInWin))
  );
}
