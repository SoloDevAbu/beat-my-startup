import type { MergeSetId } from './merge.ts';
import type { MergeSet } from './merge-art.ts';

/**
 * Loads one set, so that a player downloads only the pictures of the game they play. A test checks
 * every file against `mergeSetSchema`. Import from `@bms/shared/merge-sets`.
 */
const FILES: Readonly<Record<MergeSetId, () => Promise<{ default: unknown }>>> = {
  tasks: () => import('./merge-sets/tasks.json'),
  ai: () => import('./merge-sets/ai.json'),
  music: () => import('./merge-sets/music.json'),
  video: () => import('./merge-sets/video.json'),
  shop: () => import('./merge-sets/shop.json'),
  general: () => import('./merge-sets/general.json'),
};

export const loadMergeSet = async (id: MergeSetId): Promise<MergeSet> =>
  (await FILES[id]()).default as MergeSet;
