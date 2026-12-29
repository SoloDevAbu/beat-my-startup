import type { MountGameOptions } from '@bms/shared/game';
import { Bot, SKILLS } from '../src/bots/bot.ts';
import { mountFight } from '../src/mount.ts';

/** Better than any person. A skilled one still loses about 1 fight in 100. */
const SHARP = { ...SKILLS.skilled, reaction: 0.1, misjudge: 0, lapse: 0, dashSense: 1 };

/**
 * The real game with a simulated player at the controls. The browser tests load it in place
 * of the game, because they need to win. It is not part of the website.
 */
export function mountGame(options: MountGameOptions) {
  let bot: Bot | null = null;
  return mountFight(
    {
      ...options,
      onEvent(event) {
        if (event.type === 'started') bot = new Bot(SHARP, event.seed);
        options.onEvent(event);
      },
    },
    { driver: (fight) => bot?.decide(fight) ?? { moveX: 0, moveY: 0, dash: false } },
  );
}
