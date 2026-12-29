import type { Dare } from '@bms/shared';

/** What a player hears after a fight that a friend dared them to do. */
export function compareScores(mine: number, { name, score }: Dare): string {
  const friend = name ?? 'your friend';
  const gap = score - mine;
  if (gap < 0) return `You beat ${friend}, who has ${score.toLocaleString('en-US')}!`;
  if (gap === 0) return `Exactly as many as ${friend}.`;
  return `${gap.toLocaleString('en-US')} ${gap === 1 ? 'point' : 'points'} behind ${friend}.`;
}
