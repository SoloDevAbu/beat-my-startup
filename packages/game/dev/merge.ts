/**
 * Development page for the merge game alone: `pnpm playground`, then /merge.html.
 * ?set=music  ?difficulty=hard  ?seed=7  ?bot=average (a bot plays)
 */
import { difficultySchema, mergeSetIdSchema } from '@bms/shared';
import { DEMO_MERGES } from '@bms/shared/demo-merges';
import { choose, MERGE_SKILLS } from '../src/merge/bot.ts';
import { mountMerge } from '../src/merge/index.ts';
import { Rng } from '../src/sim/rng.ts';

const query = new URLSearchParams(location.search);
const parent = document.querySelector<HTMLElement>('#game');
if (!parent) throw new Error('Missing #game');
const seed = Number(query.get('seed') ?? 1);
const set = mergeSetIdSchema.parse(query.get('set') ?? 'productivity');
const name = query.get('bot') as keyof typeof MERGE_SKILLS | null;
const skill = name && MERGE_SKILLS[name];
const rng = new Rng(seed);
let nextDrop = 0;

const game = await mountMerge({
  parent,
  config: {
    ...DEMO_MERGES.general.config,
    set,
    difficulty: difficultySchema.parse(query.get('difficulty') ?? 'normal'),
  },
  reducedMotion: window.matchMedia('(prefers-reduced-motion: reduce)').matches,
  onEvent(event) {
    if (event.type === 'started') nextDrop = 0;
    if (event.type === 'ended') setTimeout(() => game.start(seed), 800);
  },
  ...(skill && {
    driver: (sim) => {
      const drop = sim.seconds >= nextDrop;
      if (drop) nextDrop = sim.seconds + skill.pace;
      return { aim: drop ? choose(sim, skill, rng) : null, drop };
    },
  }),
});
game.start(seed);
