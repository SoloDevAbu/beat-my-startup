import { ATTACK_IDS, type AttackId, type BossConfig, playStatsSchema } from '@bms/shared';
import { sampleBoss } from '@bms/shared/testing';
import { describe, expect, it } from 'vitest';
import { Bot, SKILLS, type Skill } from '../bots/bot.ts';
import { simulate, triesToWin } from '../bots/simulate.ts';
import { DT, FIELD, PLAYER, STEPS_PER_SECOND, TIMING } from './constants.ts';
import { createFight, fightStats, stepFight } from './fight.ts';
import { angleDiff, gapsAhead, greenInset, zoneHits } from './hazards.ts';
import { Rng } from './rng.ts';
import type { Bullet, Fight, FightInput, Zone } from './types.ts';

const STAY: FightInput = { moveX: 0, moveY: 0, dash: false };
const only = (id: AttackId): BossConfig => ({ ...sampleBoss, attacks: [{ id, label: id }] });

const PERFECT: Skill = {
  reaction: 0,
  think: 0.05,
  speed: 300,
  horizon: 1,
  misjudge: 0,
  attention: 99,
  dashSense: 1,
  lapse: 0,
};

function run(fight: Fight, seconds: number, input: FightInput = STAY): void {
  for (let i = 0; i < seconds * STEPS_PER_SECOND; i++) stepFight(fight, input);
}

/** A fight past its intro, with nothing planned, so a test can place its own danger. */
function quietFight(): Fight {
  const fight = createFight(sampleBoss, 1);
  fight.phase = 'fight';
  fight.nextStep = Number.POSITIVE_INFINITY;
  return fight;
}

function bulletAt(x: number, y: number): Bullet {
  const still = { vx: 0, vy: 0, radius: 8, life: 9, hp: 0 };
  return { id: 0, by: 'rain', kind: 'shot', x, y, ...still };
}

describe('a fight', () => {
  it('is the same every time for the same boss, seed and inputs', () => {
    expect(simulate(sampleBoss, 7, SKILLS.average)).toEqual(
      simulate(sampleBoss, 7, SKILLS.average),
    );
    expect(simulate(sampleBoss, 7, SKILLS.average)).not.toEqual(
      simulate(sampleBoss, 8, SKILLS.average),
    );
  });

  it('reports stats that the server accepts, for wins and losses', () => {
    const outcomes = new Set<string>();
    for (let seed = 1; seed <= 12; seed++) {
      const skill = seed % 2 === 0 ? SKILLS.beginner : SKILLS.skilled;
      const { hitsBy: _h, attacksSeen: _a, ...stats } = simulate(sampleBoss, seed, skill);
      expect(playStatsSchema.parse(stats)).toEqual(stats);
      outcomes.add(stats.outcome);
    }
    expect([...outcomes].sort()).toEqual(['lose', 'win']);
  });

  it('goes through the stages in order, and clears all danger between them', () => {
    const fight = createFight(sampleBoss, 3);
    const stages: number[] = [];
    while (fight.phase !== 'over') {
      fight.player.hurt = 1;
      fight.player.x = fight.boss.x;
      stepFight(fight, STAY);
      const change = fight.events.find((e) => e.type === 'stage');
      if (change) {
        stages.push(change.stage);
        expect(fight.phase).toBe('shift');
        expect([...fight.bullets, ...fight.zones, ...fight.queue]).toEqual([]);
      }
    }
    expect(stages).toEqual([2, 3]);
    expect(fight.outcome).toBe('win');
    expect(fightStats(fight)).toMatchObject({ bossDamagePermille: 1_000, stageReached: 3 });
  });

  it('starts with the first attack and opens a stage with its new attack', () => {
    const fight = createFight(sampleBoss, 5);
    const used: Record<number, string[]> = { 1: [], 2: [], 3: [] };
    while (fight.phase !== 'over') {
      fight.player.hurt = 1;
      fight.player.x = fight.boss.x;
      stepFight(fight, STAY);
      for (const e of fight.events) if (e.type === 'attack') used[fight.boss.stage]?.push(e.id);
    }
    expect(used[1]?.[0]).toBe('aimed-shot');
    expect(used[2]?.[0]).toBe('ring-burst');
    expect(used[3]?.[0]).toBe('laser-sweep');
    expect(used[1]).not.toContain('ring-burst');
    expect(used[2]).not.toContain('laser-sweep');
  });

  it('ends as a loss at the time limit', () => {
    const fight = createFight(sampleBoss, 1);
    while (fight.phase !== 'over') {
      fight.player.hurt = 1;
      fight.shots = [];
      stepFight(fight, STAY);
    }
    expect(fight.outcome).toBe('lose');
    expect(fight.step * DT).toBeCloseTo(TIMING.limit, 1);
    expect(fightStats(fight).bossDamagePermille).toBeLessThan(1_000);
  });

  it('does not move once it is over', () => {
    const fight = createFight(sampleBoss, 1);
    while (fight.phase !== 'over') stepFight(fight, STAY);
    const { step } = fight;
    stepFight(fight, STAY);
    expect(fight.step).toBe(step);
    expect(fight.events).toEqual([]);
  });
});

describe('the player', () => {
  it('stays inside the field and cannot move faster than the limit', () => {
    const fight = quietFight();
    const { x } = fight.player;
    stepFight(fight, { moveX: 999, moveY: 0, dash: false });
    expect(fight.player.x - x).toBeCloseTo(PLAYER.maxSpeed * DT);
    run(fight, 2, { moveX: 999, moveY: 999, dash: false });
    expect(fight.player).toMatchObject({ x: FIELD.right, y: FIELD.bottom });
  });

  it('loses one heart for a hit, then is safe for a moment', () => {
    const fight = quietFight();
    fight.bullets = [bulletAt(fight.player.x, fight.player.y)];
    run(fight, PLAYER.hurtTime - 0.1);
    expect(fight.hitsTaken).toBe(1);
    run(fight, 0.3);
    expect(fight.hitsTaken).toBe(2);
    expect(fight.player.hp).toBe(fight.tuning.hearts - 2);
  });

  it('dashes through danger unhurt and gets a counter for it', () => {
    const fight = quietFight();
    const { x, y } = fight.player;
    fight.bullets = [bulletAt(x + 45, y)];
    stepFight(fight, { moveX: 1, moveY: 0, dash: true });
    run(fight, PLAYER.dashSafeTime);
    expect(fight.player.x).toBeGreaterThan(x + 80);
    expect(fight.hitsTaken).toBe(0);
    expect(fight.player.counter).toBeGreaterThan(0);
    expect(fight.dashes).toBe(1);
  });

  it('gets no counter for a dash through nothing, and must wait before the next dash', () => {
    const fight = quietFight();
    run(fight, 0.5, { moveX: 1, moveY: 0, dash: true });
    expect(fight.player.counter).toBe(0);
    expect(fight.dashes).toBe(1);
    run(fight, PLAYER.dashCooldown, { moveX: 1, moveY: 0, dash: true });
    expect(fight.dashes).toBe(2);
  });

  it('turns a dash into a wall around', () => {
    const fight = quietFight();
    fight.player.x = FIELD.right;
    fight.player.faceX = 1;
    stepFight(fight, { ...STAY, dash: true });
    run(fight, 0.3);
    expect(fight.player.x).toBeLessThan(FIELD.right - 60);
  });
});

describe.each(ATTACK_IDS)('%s', (id) => {
  it('warns at least 0.4 seconds before anything can hurt', () => {
    for (const difficulty of ['easy', 'normal', 'hard'] as const) {
      const fight = createFight({ ...only(id), difficulty }, 11);
      let warnedAt: number | null = null;
      let dangers = 0;
      while (fight.phase !== 'over') {
        fight.player.hurt = 1;
        fight.player.x = fight.boss.x;
        const firing = fight.queue.length > 0;
        stepFight(fight, STAY);
        const now = fight.step * DT;
        // In stage 3 an attack can start while the last one still fires on its own warning.
        if (!firing && fight.events.some((e) => e.type === 'attack')) warnedAt = null;
        if (fight.zones.some((z) => z.warn > 0)) warnedAt ??= now;
        for (const z of fight.zones) {
          if (z.live > 0) expect(z.warnTotal).toBeGreaterThan(0.4);
        }
        if (
          !fight.boss.ramming &&
          !fight.events.some((e) => e.type === 'fire' || e.type === 'blast')
        )
          continue;
        dangers++;
        expect(now - (warnedAt ?? now)).toBeGreaterThan(0.4);
      }
      expect(dangers).toBeGreaterThan(0);
    }
  });

  it('can be dodged at every stage by a player with perfect reactions', () => {
    let hits = 0;
    let attacks = 0;
    for (let seed = 1; seed <= 6; seed++) {
      const play = simulate({ ...only(id), difficulty: 'hard' }, seed, PERFECT);
      hits += play.hitsTaken;
      attacks += play.attacksSeen[id] ?? 0;
    }
    expect(hits / attacks).toBeLessThan(0.1);
    // Six whole fights take over 5 seconds, Vitest's limit, on a busy CI runner.
  }, 30_000);
});

it.each(['aimed-shot', 'spread-fan', 'rain', 'bouncer', 'charge'] as const)(
  '%s: every bullet flies through a place that was marked first',
  (id) => {
    const fight = createFight(only(id), 4);
    const marked: { zone: Zone; until: number }[] = [];
    const known = new Set<number>();
    while (fight.phase !== 'over') {
      fight.player.hurt = 1;
      fight.player.x = fight.boss.x;
      stepFight(fight, STAY);
      for (const zone of fight.zones) {
        const last = marked.find((m) => m.zone.id === zone.id);
        if (last) last.until = fight.step;
        else marked.push({ zone, until: fight.step });
      }
      const recent = marked
        .filter((m) => fight.step - m.until < 15)
        .map((m) => m.zone)
        // Lanes stay marked after their bullet has started. Only its own mark counts here.
        .filter((z) => z.shape !== 'lane' || Math.abs(z.warnTotal - z.warn - z.launch) < 0.05);
      for (const b of fight.bullets) {
        if (known.has(b.id)) continue;
        known.add(b.id);
        const speed = Math.hypot(b.vx, b.vy);
        const x = b.x + (b.vx / speed) * 80;
        const y = b.y + (b.vy / speed) * 80;
        expect(recent.some((z) => covers(z, x, y))).toBe(true);
      }
    }
    expect(known.size).toBeGreaterThan(5);
  },
);

function covers(z: Zone, x: number, y: number): boolean {
  if (z.shape === 'lane') return Math.abs(z.x - x) < z.half;
  if (z.shape !== 'beam' && z.shape !== 'fan') return false;
  const off = Math.abs(angleDiff(Math.atan2(y - z.y, x - z.x), z.angle));
  return z.shape === 'fan' ? off < z.half + 0.01 : off * 80 < z.half;
}

it('a fan keeps to its mark when the next attack moves the boss', () => {
  for (const next of ['laser-sweep', 'shockwave', 'charge'] as const) {
    const ids = ['spread-fan', next] as const;
    const fight = createFight({ ...sampleBoss, attacks: ids.map((id) => ({ id, label: id })) }, 2);
    fight.phase = 'fight';
    fight.boss.stage = 3;
    fight.boss.hp = fight.boss.maxHp * 0.3;
    const fans: { x: number; y: number }[] = [];
    let checked = 0;
    for (let i = 0; i < 1_200; i++) {
      fight.player.hurt = 1;
      fight.shots = [];
      const known = new Set(fight.bullets.map((b) => b.id));
      stepFight(fight, STAY);
      for (const z of fight.zones) if (z.by === 'spread-fan' && z.shape === 'fan') fans.push(z);
      for (const b of fight.bullets) {
        if (known.has(b.id) || b.by !== 'spread-fan' || b.radius !== 8) continue;
        checked++;
        const near = fans.some((z) => Math.hypot(z.x - b.x, z.y - b.y) < 6);
        expect(near).toBe(true);
      }
    }
    expect(checked).toBeGreaterThan(20);
  }
});

it('the green wedge of a ring is safe up to its edges', () => {
  const ring = { id: 0, by: 'shockwave', shape: 'ring', x: 180, y: 118, half: 6 } as const;
  const [angle, gapHalf] = [Math.PI / 2, 0.17];
  const inset = greenInset({ ...ring, gapHalf });
  for (let along = 1; along < 600; along += 7) {
    for (const [side, hurts] of [
      [-1, false],
      [0, false],
      [1, false],
      [1.4, true],
    ] as const) {
      const edge = angle + side * gapHalf;
      const x = ring.x + Math.cos(angle) * inset + Math.cos(edge) * along;
      const y = ring.y + Math.sin(angle) * inset + Math.sin(edge) * along;
      const radius = Math.hypot(x - ring.x, y - ring.y);
      const times = { warn: 0, warnTotal: 1, live: 1 };
      const zone: Zone = { ...ring, ...times, radius, speed: 0, gaps: [angle], gapHalf };
      if (!hurts || along > 300) expect(zoneHits(zone, x, y)).toBe(hurts);
    }
  }
});

it('the green lane of a wall is safe up to its edges', () => {
  for (const edge of [-1, 0, 1]) {
    const fight = createFight(only('wall-gap'), 3);
    fight.phase = 'fight';
    fight.boss.stage = 3;
    fight.boss.hp = fight.boss.maxHp * 0.3;
    let walls = 0;
    for (let i = 0; i < 1_800; i++) {
      const [mark] = gapsAhead(fight.zones, fight.player.x, fight.player.y);
      fight.shots = [];
      fight.bullets = fight.bullets.filter((b) => b.by === 'wall-gap' && b.radius === 8);
      if (mark?.shape === 'gap') {
        fight.player.x = mark.x + edge * mark.half;
        walls++;
      }
      stepFight(fight, STAY);
      fight.player.hp = 3;
    }
    expect(walls).toBeGreaterThan(100);
    expect(fight.hitsTaken).toBe(0);
  }
});

it('a slam does not hit a player who just left the marked lane', () => {
  for (const side of [-50, 50]) {
    const fight = quietFight();
    fight.boss.stage = 3;
    fight.nextStep = 0;
    fight.bag = [{ id: 'charge', label: 'x' }];
    stepFight(fight, STAY);
    fight.player.x = 180 + side;
    fight.player.y = 580;
    let slammed = -1;
    while (slammed < 0 || fight.step - slammed < 24) {
      stepFight(fight, STAY);
      if (slammed < 0 && fight.events.some((e) => e.type === 'slam')) slammed = fight.step;
    }
    expect(fight.hitsTaken).toBe(0);
  }
});

// The next two play many whole fights, which can take longer than 5 seconds on a busy computer.
it('random bosses can be beaten without a hit on hard, also when attacks overlap', () => {
  let hits = 0;
  for (let seed = 1; seed <= 15; seed++) {
    const attacks = new Rng(seed).shuffle(ATTACK_IDS).slice(0, 5);
    const config = { ...sampleBoss, attacks: attacks.map((id) => ({ id, label: id })) };
    hits += simulate({ ...config, difficulty: 'hard' }, seed, PERFECT).hitsTaken;
  }
  expect(hits).toBeLessThanOrEqual(2);
}, 30_000);

it('new players who improve win a normal boss within about 3 to 6 tries', () => {
  // An estimate from simulated players. The range is wide so that small changes don't break it.
  const tries = Array.from({ length: 21 }, (_, i) => {
    const attacks = new Rng(i).shuffle(ATTACK_IDS).slice(0, 4);
    return triesToWin({ ...sampleBoss, attacks: attacks.map((id) => ({ id, label: id })) }, i);
  });
  const median = tries.sort((a, b) => a - b)[10];
  expect(median).toBeGreaterThanOrEqual(3);
  expect(median).toBeLessThanOrEqual(6);
}, 30_000);

it('a player who never moves always loses', () => {
  for (let seed = 1; seed <= 10; seed++) {
    const fight = createFight(sampleBoss, seed);
    while (fight.phase !== 'over') stepFight(fight, STAY);
    expect(fight.outcome).toBe('lose');
  }
});

it('a bot gives the same inputs for the same fight', () => {
  const inputs = () => {
    const fight = createFight(sampleBoss, 2);
    const bot = new Bot(SKILLS.average, 9);
    return Array.from({ length: 600 }, () => {
      const input = bot.decide(fight);
      stepFight(fight, input);
      return input;
    });
  };
  expect(inputs()).toEqual(inputs());
});
