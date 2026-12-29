import type { GameObjects } from 'phaser';
import { BOSS, FIELD, PLAYER, STAGE_HP, WALL, WORLD } from '../sim/constants.ts';
import { gapsAhead, greenInset } from '../sim/hazards.ts';
import type { Boss, Fight, Player, Zone } from '../sim/types.ts';
import { SIGNAL, type Theme } from './colors.ts';

type Pen = GameObjects.Graphics;
/** Longer than any line inside the world. */
const FAR = 760;
const DANGER_TOP = WALL.top;

export function drawArena(g: Pen, theme: Theme): void {
  g.clear();
  g.fillStyle(theme.background).fillRect(0, 0, WORLD.width, WORLD.height);
  g.lineStyle(1, theme.line);
  for (let x = 0; x <= WORLD.width; x += 40) g.lineBetween(x, 0, x, WORLD.height);
  for (let y = 0; y <= WORLD.height; y += 40) g.lineBetween(0, y, WORLD.width, y);
  g.lineStyle(2, theme.line).lineBetween(0, FIELD.top - 20, WORLD.width, FIELD.top - 20);
}

/** Covers what leaves the world on screens with another shape than the fight. */
export function drawFrame(g: Pen, theme: Theme): void {
  const big = 4_000;
  g.clear();
  g.fillStyle(theme.outside);
  g.fillRect(-big, -big, big, big * 3).fillRect(WORLD.width, -big, big, big * 3);
  g.fillRect(-big, -big, big * 3, big).fillRect(-big, WORLD.height, big * 3, big);
}

export function drawZones(g: Pen, { zones, boss, player }: Fight): void {
  g.clear();
  drawSafePath(g, zones, player);
  for (const z of zones) {
    if (z.warn > 0) drawWarning(g, z, 1 - z.warn / z.warnTotal, boss);
    else if (z.live > 0) drawDanger(g, z);
  }
}

const STUB = 60;

/**
 * Green shows where to be. Only the next wall or ring to arrive gets a full-length mark. Later ones
 * get a short one, because following those too early means flying into the first.
 */
function drawSafePath(g: Pen, zones: readonly Zone[], ship: Player): void {
  const { player } = SIGNAL;
  gapsAhead(zones, ship.x, ship.y).forEach((z, i) => {
    const next = i === 0;
    if (z.shape === 'ring') {
      const length = next ? FAR : z.radius + STUB;
      for (const gap of z.gaps) {
        const inset = greenInset(z);
        const x = z.x + Math.cos(gap) * inset;
        const y = z.y + Math.sin(gap) * inset;
        const [from, to] = [gap - z.gapHalf, gap + z.gapHalf];
        wedge(g, x, y, Math.max(length - inset, STUB), from, to, player, next ? 0.2 : 0.12);
      }
      return;
    }
    const height = next ? WORLD.height - DANGER_TOP : STUB;
    g.fillStyle(player, next ? 0.16 : 0.1);
    g.fillRect(z.x - z.half, DANGER_TOP, z.half * 2, height);
    if (!next) return;
    g.fillStyle(player, 0.55);
    const slide = (1 - z.warn / z.warnTotal) * 2;
    for (let n = 0; n < 4; n++) {
      const y = 200 + ((n / 4 + slide) % 1) * 380;
      g.fillTriangle(z.x - 11, y, z.x + 11, y, z.x, y + 12);
    }
  });
}

/** `ready` goes from 0 to 1 while the warning runs. Yellow is danger to come. */
function drawWarning(g: Pen, z: Zone, ready: number, boss: Boss): void {
  const { warning } = SIGNAL;
  const alpha = 0.12 + ready * 0.25;
  switch (z.shape) {
    case 'circle':
      g.fillStyle(warning, 0.12).fillCircle(z.x, z.y, z.radius);
      g.fillStyle(warning, 0.3).fillCircle(z.x, z.y, z.radius * ready);
      g.lineStyle(2, warning, 0.9).strokeCircle(z.x, z.y, z.radius);
      break;
    case 'beam':
      if (z.spin !== 0) {
        // The area that the beam is about to sweep, with lines that run in its direction.
        const end = z.angle + z.spin * z.live;
        wedge(g, z.x, z.y, FAR, z.angle, end, warning, 0.09);
        for (let i = 0; i < 3; i++) {
          const at = z.angle + (end - z.angle) * ((ready * 1.5 + i / 3) % 1);
          ray(g, z.x, z.y, at, 2, warning, 0.35);
        }
      }
      ray(g, z.x, z.y, z.angle, z.half * 2, warning, alpha);
      ray(g, z.x, z.y, z.angle, 2, warning, 0.9);
      break;
    case 'ring':
      g.lineStyle(3, warning, 0.4 + ready * 0.6);
      g.strokeCircle(z.x, z.y, z.radius + (1 - ready) * 50);
      break;
    case 'lane': {
      const x = z.x - z.half;
      const height = WORLD.height - DANGER_TOP;
      const filled = (z.warnTotal - z.warn) / z.launch;
      if (filled > 1) {
        // Bullets on their way down only need a faint lane. The boss itself needs a strong one.
        g.fillStyle(warning, z.by === 'charge' ? 0.35 : 0.07).fillRect(
          x,
          DANGER_TOP,
          z.half * 2,
          height,
        );
        break;
      }
      g.fillStyle(warning, 0.1).fillRect(x, DANGER_TOP, z.half * 2, height);
      g.fillStyle(warning, 0.16).fillRect(x, DANGER_TOP, z.half * 2, height * filled);
      g.lineStyle(2, warning, 0.6).strokeRect(x, DANGER_TOP, z.half * 2, height + 4);
      break;
    }
    case 'fan':
      wedge(g, z.x, z.y, 90 + ready * 380, z.angle - z.half, z.angle + z.half, warning, alpha / 2);
      break;
    case 'charge-up':
      drawChargeUp(g, z, ready, boss);
      break;
    case 'gap': {
      if (z.warnTotal - z.warn > z.launch) break;
      const right = z.x + z.half;
      g.fillStyle(warning, 0.5);
      g.fillRect(0, DANGER_TOP, z.x - z.half, 12);
      g.fillRect(right, DANGER_TOP, WORLD.width - right, 12);
      break;
    }
  }
}

/** Three warnings around the boss that look different, because each needs a different answer. */
function drawChargeUp(
  g: Pen,
  z: Extract<Zone, { shape: 'charge-up' }>,
  ready: number,
  boss: Boss,
): void {
  const { warning } = SIGNAL;
  const strong = 0.4 + ready * 0.6;
  if (z.look === 'ring') {
    g.lineStyle(3, warning, strong);
    g.strokeCircle(boss.x, boss.y, BOSS.radius + 6 + (1 - ready) * 50);
    g.lineStyle(2, warning, strong / 2);
    g.strokeCircle(boss.x, boss.y, BOSS.radius + 6 + (1 - ready) * 90);
  } else if (z.look === 'spiral') {
    // Curved arms that turn the way the bullets will.
    const turn = z.angle - z.spin * (1 - ready);
    g.lineStyle(4, warning, strong);
    for (let arm = 0; arm < z.arms; arm++) {
      const start = turn + (arm / z.arms) * Math.PI * 2;
      g.beginPath();
      for (let i = 0; i <= 8; i++) {
        const angle = start - z.spin * i * 0.07;
        const distance = BOSS.radius + 6 + i * 9 * (0.4 + ready * 0.6);
        const x = boss.x + Math.cos(angle) * distance;
        const y = boss.y + Math.sin(angle) * distance;
        if (i === 0) g.moveTo(x, y);
        else g.lineTo(x, y);
      }
      g.strokePath();
    }
  } else {
    // Darts that slide out on the sides where they will be launched.
    g.fillStyle(warning, strong);
    for (const angle of z.angles) {
      const point = (turn: number, distance: number) =>
        [boss.x + Math.cos(turn) * distance, boss.y + Math.sin(turn) * distance] as const;
      const base = BOSS.radius + 6 + ready * 16;
      g.fillTriangle(
        ...point(angle - 0.2, base),
        ...point(angle + 0.2, base),
        ...point(angle, base + 26),
      );
    }
  }
}

function drawDanger(g: Pen, z: Zone): void {
  const { danger, dangerCore } = SIGNAL;
  if (z.shape === 'circle') {
    g.fillStyle(danger, 0.85).fillCircle(z.x, z.y, z.radius);
    g.fillStyle(dangerCore).fillCircle(z.x, z.y, z.radius * 0.6);
  } else if (z.shape === 'beam') {
    ray(g, z.x, z.y, z.angle, z.half * 2 + 6, danger, 0.45);
    ray(g, z.x, z.y, z.angle, z.half * 2, danger, 1);
    ray(g, z.x, z.y, z.angle, z.half * 0.8, dangerCore, 1);
  } else if (z.shape === 'ring') {
    const gaps = [...z.gaps].sort((a, b) => a - b);
    gaps.forEach((gap, i) => {
      const from = gap + z.gapHalf;
      const to = (gaps[i + 1] ?? (gaps[0] ?? 0) + Math.PI * 2) - z.gapHalf;
      arc(g, z.x, z.y, z.radius, from, to, z.half * 2, danger);
      arc(g, z.x, z.y, z.radius, from, to, 4, dangerCore);
    });
  }
}

function ray(g: Pen, x: number, y: number, angle: number, width: number, c: number, a: number) {
  g.lineStyle(width, c, a);
  g.lineBetween(x, y, x + Math.cos(angle) * FAR, y + Math.sin(angle) * FAR);
}

function wedge(
  g: Pen,
  x: number,
  y: number,
  radius: number,
  a: number,
  b: number,
  color: number,
  alpha: number,
) {
  const [from, to] = a < b ? [a, b] : [b, a];
  g.fillStyle(color, alpha).slice(x, y, radius, from, to).fillPath();
}

function arc(
  g: Pen,
  x: number,
  y: number,
  radius: number,
  from: number,
  to: number,
  width: number,
  color: number,
) {
  g.lineStyle(width, color).beginPath().arc(x, y, radius, from, to).strokePath();
}

/** A plain-shape boss. Phase 4 replaces it with art for each body. */
export function drawBoss(g: Pen, fight: Fight, theme: Theme, seconds: number, hit: boolean): void {
  const { boss, player } = fight;
  const { stage } = boss;
  const r = BOSS.radius;
  g.clear();
  g.setPosition(boss.x, boss.y);
  // Harmless while it climbs back up after a slam.
  g.setAlpha(!boss.ramming && boss.y > BOSS.home.y + 40 ? 0.45 : 1);
  const spikes = 5 + stage * 3;
  const turn = seconds * (0.3 + stage * 0.4 + (fight.lastStand ? 1.5 : 0));
  const point = (angle: number, distance: number) =>
    [Math.cos(angle) * distance, Math.sin(angle) * distance] as const;
  g.fillStyle(theme.bossTrim);
  for (let i = 0; i < spikes; i++) {
    const a = turn + (i / spikes) * Math.PI * 2;
    g.fillTriangle(
      ...point(a - 0.13, r * 0.95),
      ...point(a + 0.13, r * 0.95),
      ...point(a, r + 5 + stage * 4),
    );
  }
  if (fight.lastStand) {
    // A slow heartbeat, about once a second.
    const beat = 0.5 + 0.5 * Math.sin(seconds * 7);
    g.fillStyle(SIGNAL.danger, 0.25).fillCircle(0, 0, r + 12 + beat * 8);
  }
  g.fillStyle(theme.boss).fillCircle(0, 0, r);
  if (fight.lastStand) g.fillStyle(SIGNAL.danger, 0.45).fillCircle(0, 0, r);
  // Shots land ten times a second, so a hit makes the boss glow steadily. Real flashing at that
  // speed can trigger seizures.
  if (hit) g.fillStyle(SIGNAL.dangerCore, 0.3).fillCircle(0, 0, r);
  g.lineStyle(4, theme.bossDark).strokeCircle(0, 0, r - 5);
  // The eyes follow the player. The eyebrows drop with every stage.
  const [lookX, lookY] = point(Math.atan2(player.y - boss.y, player.x - boss.x), 4);
  for (const side of [-1, 1]) {
    g.fillStyle(SIGNAL.dangerCore).fillCircle(side * 15, -4, 10);
    g.fillStyle(theme.bossDark).fillCircle(side * 15 + lookX, -4 + lookY, 5);
    const drop = stage * 4;
    g.lineStyle(5, theme.bossDark).lineBetween(side * 28, -18 - drop / 2, side * 6, -18 + drop);
  }
  const open = fight.zones.some((z) => z.warn > 0) ? 9 : 4;
  g.fillStyle(theme.bossDark).fillRoundedRect(-13, 14, 26, open + stage * 2, 3);
}

/** `seconds` drives the blinking after a hit. Pass 0 for a steady, faded ship instead. */
export function drawPlayer(g: Pen, p: Player, seconds: number): void {
  g.clear();
  const { player, playerDim, dangerCore } = SIGNAL;
  const faded = p.dashSafe > 0 || (p.hurt > 0 && Math.floor(seconds * 6) % 2 === 0);
  g.fillStyle(p.counter > 0 ? dangerCore : player, faded ? 0.4 : 1);
  g.fillTriangle(p.x, p.y - 17, p.x - 13, p.y + 12, p.x + 13, p.y + 12);
  // The part that can be hit.
  g.fillStyle(0x0b1512).fillCircle(p.x, p.y, PLAYER.radius + 1.5);
  g.fillStyle(0xffffff).fillCircle(p.x, p.y, PLAYER.radius - 1.5);
  if (p.dashCooldown > 0) {
    const share = 1 - p.dashCooldown / PLAYER.dashCooldown;
    const top = -Math.PI / 2;
    g.lineStyle(3, playerDim, 0.9).strokeCircle(p.x, p.y, 22);
    arc(g, p.x, p.y, 22, top, top + share * Math.PI * 2, 3, player);
  }
}

export function drawBars(g: Pen, fight: Fight, theme: Theme, shownHp: number): void {
  g.clear();
  const { boss, player, tuning } = fight;
  const x = 12;
  const y = 32;
  const width = WORLD.width - x * 2;
  g.fillStyle(0x000000, 0.5).fillRect(x - 2, y - 2, width + 4, 14);
  g.fillStyle(SIGNAL.dangerCore).fillRect(x, y, (width * shownHp) / boss.maxHp, 10);
  g.fillStyle(fight.lastStand ? SIGNAL.danger : theme.boss).fillRect(
    x,
    y,
    (width * boss.hp) / boss.maxHp,
    10,
  );
  g.fillStyle(0x000000, 0.8);
  for (const part of [STAGE_HP.second, STAGE_HP.third]) {
    g.fillRect(x + width * part - 1.5, y - 2, 3, 14);
  }
  for (let i = 0; i < tuning.hearts; i++) {
    const full = i < player.hp;
    drawHeart(g, x + 9 + i * 21, 59, full ? SIGNAL.danger : 0x000000, full ? 1 : 0.45);
  }
}

function drawHeart(g: Pen, x: number, y: number, color: number, alpha: number): void {
  g.fillStyle(color, alpha);
  g.fillCircle(x - 3.6, y - 2, 4.4).fillCircle(x + 3.6, y - 2, 4.4);
  g.fillTriangle(x - 7.6, y, x + 7.6, y, x, y + 8);
}
