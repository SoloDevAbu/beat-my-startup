import type { MountGame } from '@bms/shared/game';
import { mountFight } from './mount.ts';

export const mountGame: MountGame = async (options) => {
  const { advance: _internal, ...handle } = await mountFight(options);
  return handle;
};
