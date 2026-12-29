import type { MountGameOptions } from '@bms/shared/game';
import { Bot, SKILLS } from '../src/bots/bot.ts';
import { choose, type MergeSkill } from '../src/merge/bot.ts';
import { type MountMergeOptions, mountMerge as mountPuzzle } from '../src/merge/index.ts';
import { mountFight } from '../src/mount.ts';
import { Rng } from '../src/sim/rng.ts';

/** Better than any person. A skilled one still loses about 1 fight in 100. */
const SHARP = { ...SKILLS.skilled, reaction: 0.1, misjudge: 0, lapse: 0, dashSense: 1 };

/** Quick and careful. It still fills the box in about 1 game in 5. */
const TIDY: MergeSkill = { careless: 0, shake: 0, pace: 0.6, foresight: 1 };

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

/** The same for the merge game. */
export function mountMerge(options: MountMergeOptions) {
  const rng = new Rng(1);
  let next = 0;
  return mountPuzzle({
    ...options,
    onEvent(event) {
      if (event.type === 'started') next = 0;
      options.onEvent(event);
    },
    driver(sim) {
      const drop = sim.seconds >= next;
      if (drop) next = sim.seconds + TIDY.pace;
      return { aim: drop ? choose(sim, TIDY, rng) : null, drop };
    },
  });
}
