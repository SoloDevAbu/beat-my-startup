import type { GameObjects } from 'phaser';
import type { Light } from '../art/arenas.ts';
import type { Eye } from '../art/bosses.ts';
import { INK } from '../art/sculpture.ts';
import { BOSS, PLAYER, STAGE_HP, WALL, WORLD } from '../sim/constants.ts';
import { gapsAhead, greenInset } from '../sim/hazards.ts';
import type { Boss, Fight, Player, Zone } from '../sim/types.ts';
import { SIGNAL, type Theme } from './colors.ts';
import { PIXEL } from './textures.ts';

type Pen = GameObjects.Graphics;
/** Longer than any line inside the world. */
const FAR = 760;
const DANGER_TOP = WALL.top;
/** The health bar. The page's sound button has the space on its right. */
const BAR = { x: 14, y: 32, width: 292 } as const;

/** Lamps of the arena. `seconds` makes them blink. Pass 0 to keep them all on. */
export function drawLights(g: Pen, lights: readonly Light[], seconds: number): void {
  g.clear();
  for (const { x, y, width, height, color, every, shift } of lights) {
    const on = seconds === 0 || (seconds / every + shift) % 1 < 0.65;
    if (!on) continue;
    g.fillStyle(color);
    g.fillRect(Math.floor(x) * PIXEL, Math.floor(y) * PIXEL, width * PIXEL, height * PIXEL);
  }
}

/** Covers what leaves the world on screens with another shape than the fight. */
export function drawFrame(g: Pen, theme: Theme): void {
  const big = 4_000;
  g.clear();
  g.fillStyle(theme.outside);
  g.fillRect(-big, -big, big, big * 3).fillRect(WORLD.width, -big, big, big * 3);
  // Above and below, the arena goes on in the dark.
  g.fillStyle(theme.outside, 0.7);
  g.fillRect(0, -big, WORLD.width, big).fillRect(0, WORLD.height, WORLD.width, big);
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
      drawFan(g, z, ready);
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

/** The area that a burst is about to cover, with edges and a front that grows with it. */
function drawFan(g: Pen, z: Extract<Zone, { shape: 'fan' }>, ready: number): void {
  const { warning } = SIGNAL;
  const [from, to] = [z.angle - z.half, z.angle + z.half];
  const reach = 90 + ready * 380;
  wedge(g, z.x, z.y, FAR, from, to, warning, 0.07);
  wedge(g, z.x, z.y, reach, from, to, warning, 0.12 + ready * 0.12);
  for (const edge of [from, to]) ray(g, z.x, z.y, edge, 2, warning, 0.4 + ready * 0.4);
  arc(g, z.x, z.y, reach, from, to, 4, warning);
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
    g.fillStyle(danger).fillCircle(z.x, z.y, z.radius);
    g.fillStyle(0xff8f5a).fillCircle(z.x, z.y, z.radius * 0.8);
    g.fillStyle(dangerCore).fillCircle(z.x, z.y, z.radius * 0.6);
  } else if (z.shape === 'beam') {
    ray(g, z.x, z.y, z.angle, z.half * 2 + 10, danger, 0.35);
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

/** Pupils follow the player, one art pixel at a time. */
export function drawPupils(g: Pen, eyes: readonly Eye[], boss: Boss, player: Player): void {
  g.clear();
  for (const { x, y, size, color } of eyes) {
    const angle = Math.atan2(player.y - boss.y - y * PIXEL, player.x - boss.x - x * PIXEL);
    const reach = size > 2 ? 1.6 : 1;
    const left = Math.round(x - size / 2 + Math.cos(angle) * reach);
    const top = Math.round(y - size / 2 + Math.sin(angle) * reach);
    g.fillStyle(color).fillRect(left * PIXEL, top * PIXEL, size * PIXEL, size * PIXEL);
    if (size > 2) g.fillStyle(0xffffff).fillRect(left * PIXEL, top * PIXEL, PIXEL, PIXEL);
  }
}

/** The part of the ship that can be hit, its engine flame and the wait for the next dash. */
export function drawShipParts(g: Pen, p: Player, seconds: number): void {
  g.clear();
  const { player, playerDim, warning, dangerCore } = SIGNAL;
  g.fillStyle(0xffffff).fillCircle(p.x, p.y, PLAYER.radius - 1.5);
  const long = Math.floor(seconds * 14) % 2 === 0 ? 8 : 4;
  const boost = p.dash > 0 ? 8 : 0;
  g.fillStyle(p.counter > 0 ? dangerCore : warning, 0.9);
  g.fillRect(p.x - 3, p.y + 16, 6, long + boost);
  g.fillStyle(dangerCore).fillRect(p.x - 1, p.y + 16, 2, long / 2 + boost);
  if (p.dashCooldown > 0) {
    const share = 1 - p.dashCooldown / PLAYER.dashCooldown;
    g.fillStyle(0x0b1512, 0.8).fillRect(p.x - 18, p.y + 30, 36, 6);
    g.fillStyle(playerDim).fillRect(p.x - 16, p.y + 32, 32, 2);
    g.fillStyle(player).fillRect(p.x - 16, p.y + 32, Math.round(share * 16) * PIXEL, 2);
  }
}

/** Solid, because bullets that fly past the boss must not hide the health or the hearts. */
export function drawBars(g: Pen, fight: Fight, theme: Theme, shownHp: number): void {
  g.clear();
  const { boss, player, tuning } = fight;
  const { x, y, width } = BAR;
  const [shadow, , , shine] = theme.colors.main;
  g.fillStyle(INK)
    .fillRect(x - 4, y - 2, width + 8, 14)
    .fillRect(x - 2, y - 4, width + 4, 18);
  g.fillStyle(shadow).fillRect(x, y, width, 10);
  const part = (hp: number) => Math.ceil(((width / PIXEL) * hp) / boss.maxHp) * PIXEL;
  g.fillStyle(SIGNAL.dangerCore).fillRect(x, y, part(shownHp), 10);
  g.fillStyle(fight.lastStand ? SIGNAL.danger : theme.boss).fillRect(x, y, part(boss.hp), 10);
  g.fillStyle(fight.lastStand ? 0xff9a8a : shine).fillRect(x, y, part(boss.hp), 2);
  g.fillStyle(INK);
  for (const share of [STAGE_HP.second, STAGE_HP.third]) {
    g.fillRect(x + Math.round((width * share) / PIXEL) * PIXEL, y, PIXEL, 10);
  }
  for (let i = 0; i < tuning.hearts; i++) drawHeart(g, x - 2 + i * 22, y + 18, i < player.hp);
}

const HEART = ['.kk.kk..', 'krrkrrk.', 'krwrrrdk', 'krrrrrdk', '.krrrdk.', '..krdk..', '...kk...'];

function drawHeart(g: Pen, x: number, y: number, full: boolean): void {
  HEART.forEach((row, dy) => {
    [...row].forEach((dot, dx) => {
      if (dot === '.') return;
      const inside = { r: SIGNAL.danger, w: SIGNAL.dangerCore, d: 0xb3263f }[dot];
      g.fillStyle(inside === undefined ? INK : full ? inside : 0x3a2a38);
      g.fillRect(x + dx * PIXEL, y + dy * PIXEL, PIXEL, PIXEL);
    });
  });
}
