import type { AttackId, BossConfig, PlayStats } from '@bms/shared';
import { createFight, fightStats, stepFight } from '../sim/fight.ts';
import { Bot, type Skill } from './bot.ts';

export { SKILLS } from './bot.ts';

export interface SimulatedPlay extends PlayStats {
  hitsBy: Partial<Record<AttackId, number>>;
  attacksSeen: Partial<Record<AttackId, number>>;
}

/** Plays one whole fight without drawing it. The same arguments always give the same result. */
export function simulate(config: BossConfig, seed: number, skill: Skill): SimulatedPlay {
  const fight = createFight(config, seed);
  const bot = new Bot(skill, seed ^ 0x5bd1e995);
  const hitsBy: SimulatedPlay['hitsBy'] = {};
  const attacksSeen: SimulatedPlay['attacksSeen'] = {};
  while (fight.phase !== 'over') {
    stepFight(fight, bot.decide(fight));
    for (const event of fight.events) {
      if (event.type === 'player-hit') hitsBy[event.by] = (hitsBy[event.by] ?? 0) + 1;
      if (event.type === 'attack') attacksSeen[event.id] = (attacksSeen[event.id] ?? 0) + 1;
    }
  }
  return { ...fightStats(fight), hitsBy, attacksSeen };
}
