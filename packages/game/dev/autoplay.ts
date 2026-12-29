import type { MountGameOptions } from '@bms/shared/game';
import { Bot, SKILLS } from '../src/bots/bot.ts';
import { mountFight } from '../src/mount.ts';

/**
 * The real game with a skilled simulated player at the controls. The browser tests load it in place
 * of the game, because they need to win. It is not part of the website.
 */
export function mountGame(options: MountGameOptions) {
  let bot: Bot | null = null;
  return mountFight(
    {
      ...options,
      onEvent(event) {
        if (event.type === 'started') bot = new Bot(SKILLS.skilled, event.seed);
        options.onEvent(event);
      },
    },
    { driver: (fight) => bot?.decide(fight) ?? { moveX: 0, moveY: 0, dash: false } },
  );
}
