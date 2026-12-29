/**
 * Development page for the fight alone: `pnpm playground`.
 * ?attacks=rain,spiral,homing  ?difficulty=hard  ?seed=7  ?bot=average (a bot plays)
 * ?body=ghost  ?arena=void  ?prop=coin  ?colors=e4572e,29335c,f3a712  ?name=Boss
 * ?manual (time moves only through `window.fight.advance(steps)`)
 */
import {
  arenaIdSchema,
  attackIdSchema,
  bodyIdSchema,
  difficultySchema,
  paletteSchema,
  propIdSchema,
} from '@bms/shared';
import { sampleBoss } from '@bms/shared/testing';
import { Bot, SKILLS, type SkillName } from '../src/bots/bot.ts';
import { type InternalHandle, mountFight } from '../src/mount.ts';

declare global {
  interface Window {
    fight?: InternalHandle;
    fightEvents: unknown[];
  }
}

const query = new URLSearchParams(location.search);
const parent = document.querySelector<HTMLElement>('#game');
if (!parent) throw new Error('Missing #game');
const seed = Number(query.get('seed') ?? 1);
const names = query
  .get('attacks')
  ?.split(',')
  .map((id) => attackIdSchema.parse(id));
const [primary, secondary, accent] = (query.get('colors') ?? '').split(',').map((c) => `#${c}`);
const look = {
  bossName: query.get('name') ?? sampleBoss.bossName,
  body: bodyIdSchema.parse(query.get('body') ?? sampleBoss.body),
  arena: arenaIdSchema.parse(query.get('arena') ?? sampleBoss.arena),
  prop: propIdSchema.parse(query.get('prop') ?? sampleBoss.prop),
  palette: accent ? paletteSchema.parse({ primary, secondary, accent }) : sampleBoss.palette,
};
const skill = query.get('bot') as SkillName | null;
const makeBot = () => (skill ? new Bot(SKILLS[skill], seed ^ 0x5bd1e995) : null);
let bot = makeBot();
window.fightEvents = [];

const fight = await mountFight(
  {
    parent,
    config: {
      ...sampleBoss,
      ...look,
      difficulty: difficultySchema.parse(query.get('difficulty') ?? 'normal'),
      attacks: names?.map((id) => ({ id, label: id })) ?? sampleBoss.attacks,
    },
    reducedMotion: window.matchMedia('(prefers-reduced-motion: reduce)').matches,
    onEvent(event) {
      window.fightEvents.push(event);
      if (event.type !== 'ended' || query.has('manual')) return;
      setTimeout(() => {
        bot = makeBot();
        fight.start(seed);
      }, 800);
    },
  },
  {
    manualClock: query.has('manual'),
    ...(skill ? { driver: (f) => bot?.decide(f) ?? { moveX: 0, moveY: 0, dash: false } } : {}),
  },
);
window.fight = fight;
fight.start(seed);
