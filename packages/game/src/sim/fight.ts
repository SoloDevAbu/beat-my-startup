import type { AttackId, BossAttack, BossConfig, PlayStats } from '@bms/shared';
import { ATTACKS, AttackTools } from './attacks.ts';
import { BOSS, DT, FIELD, PLAYER, STAGE_HP, STEPS_PER_SECOND, TIMING, WORLD } from './constants.ts';
import { angleDiff, BOUNCE_AREA, bossHits, bounce, bulletHits, zoneHits } from './hazards.ts';
import { Rng } from './rng.ts';
import { TUNING } from './tuning.ts';
import type { Bullet, Fight, FightInput } from './types.ts';

/** Attacks that leave no room for extra shots. */
const NO_PESTER: ReadonlySet<AttackId> = new Set(['charge', 'minefield', 'homing']);
/** In stage 3 the next attack starts while one of these is still going. */
const OVERLAPS: ReadonlySet<AttackId> = new Set([
  'spread-fan',
  'ring-burst',
  'spiral',
  'homing',
  'bouncer',
]);
const OVERLAP_AT = 0.55;
const HARD_TO_READ: ReadonlySet<AttackId> = new Set([
  'charge',
  'minefield',
  'wall-gap',
  'shockwave',
]);
const HOMING_TURN = 1.5;
const steps = (seconds: number) => Math.round(seconds * STEPS_PER_SECOND);
const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));

export function createFight(config: BossConfig, seed: number): Fight {
  const tuning = TUNING[config.difficulty];
  return {
    config,
    tuning,
    rng: new Rng(seed),
    step: 0,
    phase: 'intro',
    outcome: null,
    player: {
      x: WORLD.width / 2,
      y: 520,
      hp: tuning.hearts,
      faceX: 0,
      faceY: 0,
      hurt: 0,
      dash: 0,
      dashX: 0,
      dashY: 0,
      dashSafe: 0,
      dashCooldown: 0,
      dashCountered: false,
      counter: 0,
      shotTimer: 0,
    },
    boss: {
      ...BOSS.home,
      hp: tuning.bossHp,
      maxHp: tuning.bossHp,
      stage: 1,
      goal: null,
      ramming: false,
    },
    bullets: [],
    shots: [],
    zones: [],
    queue: [],
    attack: null,
    nextStep: steps(TIMING.intro),
    bag: [],
    lastAttack: null,
    stageFresh: true,
    hitsTaken: 0,
    dashes: 0,
    lastStand: false,
    nextId: 1,
    events: [],
  };
}

export const fightSeconds = (f: Fight) => f.step * DT;

/** Runs one sixtieth of a second. Does nothing once the fight is over. */
export function stepFight(f: Fight, input: FightInput): void {
  f.events = [];
  if (f.phase === 'over') return;
  f.step++;
  movePlayer(f, input);
  moveBoss(f);
  runAttacks(f);
  moveShots(f);
  if (isOver(f)) return;
  moveBullets(f);
  moveZones(f);
  hurtPlayer(f);
  if (!isOver(f) && fightSeconds(f) >= TIMING.limit) end(f, 'lose');
}

export function fightStats(f: Fight): PlayStats {
  const removed = Math.floor((1 - f.boss.hp / f.boss.maxHp) * 1_000);
  return {
    outcome: f.outcome ?? 'lose',
    durationMs: Math.round((f.step * 1_000) / STEPS_PER_SECOND),
    bossDamagePermille: f.outcome === 'win' ? 1_000 : clamp(removed, 0, 999),
    stageReached: f.boss.stage,
    hitsTaken: f.hitsTaken,
    dashes: f.dashes,
  };
}

/** A function, so that TypeScript does not assume the phase from before the last call. */
const isOver = (f: Fight) => f.phase === 'over';

function movePlayer(f: Fight, input: FightInput): void {
  const p = f.player;
  p.hurt = Math.max(0, p.hurt - DT);
  p.dash = Math.max(0, p.dash - DT);
  p.dashSafe = Math.max(0, p.dashSafe - DT);
  p.dashCooldown = Math.max(0, p.dashCooldown - DT);
  p.counter = Math.max(0, p.counter - DT);

  let { moveX, moveY } = input;
  const length = Math.hypot(moveX, moveY);
  if (length > 0.2) {
    p.faceX = moveX / length;
    p.faceY = moveY / length;
  }
  const max = PLAYER.maxSpeed * DT;
  if (length > max) {
    moveX *= max / length;
    moveY *= max / length;
  }

  if (input.dash && p.dashCooldown === 0) startDash(f);
  if (p.dash > 0) {
    const speed = (PLAYER.dashDistance / PLAYER.dashTime) * DT;
    moveX = p.dashX * speed;
    moveY = p.dashY * speed;
  }
  p.x = clamp(p.x + moveX, FIELD.left, FIELD.right);
  p.y = clamp(p.y + moveY, FIELD.top, FIELD.bottom);

  p.shotTimer = Math.max(0, p.shotTimer - DT);
  if (p.shotTimer < DT / 2 && f.phase !== 'shift') {
    p.shotTimer = PLAYER.shotInterval;
    const offsets = p.counter > 0 ? [-9, 0, 9] : [0];
    for (const dx of offsets) f.shots.push({ id: f.nextId++, x: p.x + dx, y: p.y - 14 });
  }
}

function startDash(f: Fight): void {
  const p = f.player;
  let x = p.faceX;
  let y = p.faceY;
  if (x === 0 && y === 0) x = p.x < WORLD.width / 2 ? 1 : -1;
  // A dash into a wall would go nowhere, so turn it around.
  const landing = p.x + x * PLAYER.dashDistance;
  if (Math.abs(x) > 0.5 && (landing < FIELD.left - 40 || landing > FIELD.right + 40)) x = -x;
  const height = p.y + y * PLAYER.dashDistance;
  if (Math.abs(y) > 0.5 && (height < FIELD.top - 40 || height > FIELD.bottom + 40)) y = -y;
  p.dashX = x;
  p.dashY = y;
  p.dash = PLAYER.dashTime;
  p.dashSafe = PLAYER.dashSafeTime;
  p.dashCooldown = PLAYER.dashCooldown;
  p.dashCountered = false;
  f.dashes++;
  f.events.push({ type: 'dash', x: p.x, y: p.y });
}

function moveBoss(f: Fight): void {
  const b = f.boss;
  const t = fightSeconds(f);
  const goal = b.goal ?? {
    x: BOSS.home.x + Math.sin(t * 0.9) * 90,
    y: BOSS.home.y + Math.sin(t * 2.1) * 8,
    speed: BOSS.driftSpeed,
  };
  const dx = goal.x - b.x;
  const dy = goal.y - b.y;
  const distance = Math.hypot(dx, dy);
  const move = Math.min(distance, goal.speed * DT);
  if (distance > 0) {
    b.x += (dx / distance) * move;
    b.y += (dy / distance) * move;
  }
}

function runAttacks(f: Fight): void {
  if (f.queue.length > 0) {
    const due = f.queue.filter((q) => q.step <= f.step);
    if (due.length > 0) {
      f.queue = f.queue.filter((q) => q.step > f.step);
      for (const q of due) q.run();
    }
  }
  if (f.phase === 'fight') pester(f);
  if (f.step < f.nextStep) return;
  if (f.phase !== 'fight') f.phase = 'fight';
  if (f.attack) {
    // The attack just ended: rest before the next one.
    f.attack = null;
    f.boss.goal = null;
    const rest = isRushing(f) ? 0 : (f.tuning.rest[f.boss.stage - 1] ?? 0);
    f.nextStep = f.step + steps(rest);
    return;
  }
  const attack = pickAttack(f);
  if (attack.id === 'charge' && f.queue.length > 0) {
    // The boss must not carry a burst of bullets down to the player.
    f.bag.unshift(attack);
    f.nextStep = Math.max(...f.queue.map((q) => q.step)) + 1;
    return;
  }
  f.attack = attack;
  f.events.push({ type: 'attack', id: attack.id, label: attack.label });
  const whole = ATTACKS[attack.id](new AttackTools(f, attack.id), f.boss.stage);
  const length = f.boss.stage === 3 && OVERLAPS.has(attack.id) ? whole * OVERLAP_AT : whole;
  f.nextStep = f.step + steps(length);
  // Run what the attack planned for right now.
  const now = f.queue.filter((q) => q.step <= f.step);
  f.queue = f.queue.filter((q) => q.step > f.step);
  for (const q of now) q.run();
}

/** Near its end, or when the fight takes too long, the boss stops resting. */
const isRushing = (f: Fight) => f.lastStand || fightSeconds(f) > TIMING.overtime;

/** From stage 2 the boss adds single aimed shots, so that no spot is safe for long. */
function pester(f: Fight): void {
  const every = steps((f.tuning.pester[f.boss.stage - 1] ?? 0) * (isRushing(f) ? 0.7 : 1));
  if (every === 0 || f.step % every !== 0) return;
  if (!f.attack || NO_PESTER.has(f.attack.id)) return;
  const tools = new AttackTools(f, f.attack.id);
  const { x, y } = f.boss;
  const angle = tools.aim();
  const warn = tools.warning(0.5);
  tools.zone({ shape: 'beam', x, y, angle, spin: 0, half: 4 }, warn);
  tools.at(warn, () => tools.shoot(x, y, angle, 330, { radius: 7 }));
}

/** Stage 1 uses two attacks, stage 2 adds the third, and stage 3 uses them all. */
function unlocked(f: Fight, stage: number) {
  const all = f.config.attacks;
  return stage === 3 ? all : all.slice(0, stage + 1);
}

/** A new player should not meet one of the harder attacks before anything else. */
function gentleFirst(pool: readonly BossAttack[]): BossAttack[] {
  return [...pool].sort((a, b) => Number(HARD_TO_READ.has(a.id)) - Number(HARD_TO_READ.has(b.id)));
}

function pickAttack(f: Fight) {
  if (f.bag.length === 0) {
    const stage = f.boss.stage;
    const pool = unlocked(f, stage);
    const known = stage === 1 ? pool.slice(0, 0) : unlocked(f, stage - 1);
    const last = f.lastAttack;
    // A new stage opens with its new attacks. After that the order is mixed.
    const isNew = (id: string) => f.stageFresh && !known.some((k) => k.id === id);
    const mixed = f.stageFresh && stage === 1 ? gentleFirst(pool) : f.rng.shuffle(pool);
    f.bag = [...mixed.filter((a) => isNew(a.id)), ...mixed.filter((a) => !isNew(a.id))];
    f.stageFresh = false;
    if (f.bag.length > 1 && f.bag[0]?.id === last) f.bag.push(...f.bag.splice(0, 1));
  }
  const attack = f.bag.shift() ?? f.config.attacks[0];
  if (!attack) throw new Error('A boss needs at least one attack');
  f.lastAttack = attack.id;
  return attack;
}

function moveShots(f: Fight): void {
  const b = f.boss;
  f.shots = f.shots.filter((s) => {
    s.y -= PLAYER.shotSpeed * DT;
    if (s.y < -10) return false;
    for (const target of f.bullets) {
      if (target.hp <= 0) continue;
      if (Math.hypot(target.x - s.x, target.y - s.y) > target.radius + PLAYER.shotRadius + 4) {
        continue;
      }
      target.hp--;
      if (target.hp === 0) {
        target.life = 0;
        f.events.push({ type: 'shot-down', x: target.x, y: target.y });
      }
      return false;
    }
    if (Math.hypot(b.x - s.x, b.y - s.y) > BOSS.radius + PLAYER.shotRadius) return true;
    if (f.phase === 'fight') damageBoss(f, s.x, s.y);
    return false;
  });
}

function damageBoss(f: Fight, x: number, y: number): void {
  const b = f.boss;
  b.hp--;
  f.events.push({ type: 'boss-hit', x, y });
  if (b.hp <= 0) {
    end(f, 'win');
  } else if (b.stage < 3 && b.hp <= b.maxHp * (b.stage === 1 ? STAGE_HP.second : STAGE_HP.third)) {
    const stage = b.stage === 1 ? 2 : 3;
    b.stage = stage;
    b.goal = { ...BOSS.home, speed: 420 };
    b.ramming = false;
    f.phase = 'shift';
    f.attack = null;
    f.bag = [];
    f.stageFresh = true;
    clearDanger(f);
    f.nextStep = f.step + steps(TIMING.stageShift);
    f.events.push({ type: 'stage', stage });
  } else if (!f.lastStand && b.hp <= b.maxHp * STAGE_HP.lastStand) {
    f.lastStand = true;
    f.events.push({ type: 'last-stand' });
  }
}

function clearDanger(f: Fight): void {
  f.queue = [];
  f.bullets = [];
  f.zones = [];
}

function moveBullets(f: Fight): void {
  for (const b of f.bullets) {
    b.life -= DT;
    if (b.kind === 'homing') steer(b, f.player.x, f.player.y);
    if (b.kind === 'bouncer' && b.y > BOUNCE_AREA.top + b.radius) {
      const { left, right, top, bottom } = BOUNCE_AREA;
      const [x, flipX] = bounce(b.x, b.vx * DT, left + b.radius, right - b.radius);
      const [y, flipY] = bounce(b.y, b.vy * DT, top + b.radius, bottom - b.radius);
      b.x = x;
      b.y = y;
      b.vx *= flipX;
      b.vy *= flipY;
    } else {
      b.x += b.vx * DT;
      b.y += b.vy * DT;
    }
  }
  const edge = 30;
  f.bullets = f.bullets.filter(
    (b) =>
      b.life > 0 &&
      b.x > -edge &&
      b.x < WORLD.width + edge &&
      b.y > -edge &&
      b.y < WORLD.height + edge,
  );
}

function steer(b: Bullet, x: number, y: number): void {
  const speed = Math.hypot(b.vx, b.vy);
  const angle = Math.atan2(b.vy, b.vx);
  const want = Math.atan2(y - b.y, x - b.x);
  const next = angle + clamp(angleDiff(want, angle), -HOMING_TURN * DT, HOMING_TURN * DT);
  b.vx = Math.cos(next) * speed;
  b.vy = Math.sin(next) * speed;
}

function moveZones(f: Fight): void {
  for (const z of f.zones) {
    if (z.warn > 0) {
      z.warn = Math.max(0, z.warn - DT);
      continue;
    }
    z.live -= DT;
    if (z.shape === 'beam') z.angle += z.spin * DT;
    if (z.shape === 'ring') z.radius += z.speed * DT;
  }
  f.zones = f.zones.filter((z) => z.warn > 0 || z.live > 0);
}

function hurtPlayer(f: Fight): void {
  const p = f.player;
  if (f.phase !== 'fight' || p.hurt > 0) return;
  const by = bossHits(f.boss, p.x, p.y)
    ? 'charge'
    : (f.bullets.find((b) => bulletHits(b, p.x, p.y))?.by ??
      f.zones.find((z) => zoneHits(z, p.x, p.y))?.by);
  if (!by) return;
  if (p.dashSafe > 0) {
    if (p.dashCountered) return;
    p.dashCountered = true;
    p.counter = PLAYER.counterTime;
    f.events.push({ type: 'counter', x: p.x, y: p.y });
    return;
  }
  p.hp--;
  p.hurt = PLAYER.hurtTime;
  f.hitsTaken++;
  f.events.push({ type: 'player-hit', x: p.x, y: p.y, by });
  if (p.hp <= 0) end(f, 'lose');
}

function end(f: Fight, outcome: 'win' | 'lose'): void {
  f.phase = 'over';
  f.outcome = outcome;
  if (outcome === 'win') clearDanger(f);
  f.events.push({ type: 'over', outcome });
}
