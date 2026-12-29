import { BOSS, FIELD, PLAYER, WALL } from './constants.ts';
import type { Boss, Bullet, Zone } from './types.ts';

/** Difference between two angles, from -PI to PI. */
export function angleDiff(a: number, b: number): number {
  const d = (a - b) % (Math.PI * 2);
  if (d > Math.PI) return d - Math.PI * 2;
  if (d < -Math.PI) return d + Math.PI * 2;
  return d;
}

export function bulletHits(
  b: Pick<Bullet, 'x' | 'y' | 'radius'>,
  x: number,
  y: number,
  margin = 0,
): boolean {
  const reach = b.radius + PLAYER.radius + margin;
  return (b.x - x) ** 2 + (b.y - y) ** 2 < reach * reach;
}

/** Whether a zone hurts at this point `ahead` seconds from now. The fight itself uses 0. */
export function zoneHits(z: Zone, x: number, y: number, ahead = 0, margin = 0): boolean {
  const active = ahead - z.warn;
  if (z.live <= 0 || active < 0 || active >= z.live) return false;
  const reach = PLAYER.radius + margin;
  // During the warning nothing moves, so motion counts from when the zone goes live.
  const moved = z.warn > 0 ? active : ahead;
  switch (z.shape) {
    case 'circle':
      return Math.hypot(x - z.x, y - z.y) < z.radius + reach;
    case 'beam': {
      const angle = z.angle + z.spin * moved;
      const dx = x - z.x;
      const dy = y - z.y;
      const along = dx * Math.cos(angle) + dy * Math.sin(angle);
      const across = Math.abs(dy * Math.cos(angle) - dx * Math.sin(angle));
      return along > 0 && across < z.half + reach;
    }
    case 'ring': {
      const dx = x - z.x;
      const dy = y - z.y;
      const distance = Math.hypot(dx, dy);
      if (Math.abs(distance - (z.radius + z.speed * moved)) >= z.half + reach) return false;
      const angle = Math.atan2(dy, dx);
      const slack = z.gapHalf - reach / Math.max(distance, 1);
      return !z.gaps.some((gap) => Math.abs(angleDiff(angle, gap)) < slack);
    }
    default:
      return false;
  }
}

/**
 * How far from the ring's centre its green wedge starts. A ship on the wedge's edge still fits
 * through the gap.
 */
export function greenInset(ring: { half: number; gapHalf: number }): number {
  return (ring.half + PLAYER.radius) / Math.sin(ring.gapHalf);
}

/** The gaps in walls and rings that have not reached this player yet, the nearest one first. */
export function gapsAhead(zones: readonly Zone[], x: number, y: number) {
  return zones.filter((z): z is Extract<Zone, { shape: 'gap' | 'ring' }> => {
    if (z.shape === 'gap') {
      const flown = Math.max(0, z.warnTotal - z.warn - z.launch) * z.speed;
      return WALL.top + flown < y + PASSED_BY;
    }
    return z.shape === 'ring' && z.radius < Math.hypot(x - z.x, y - z.y) + PASSED_BY;
  });
}
const PASSED_BY = 16;

export function bossHits(boss: Boss, x: number, y: number, margin = 0): boolean {
  return (
    boss.ramming && Math.hypot(boss.x - x, boss.y - y) < BOSS.radius - 6 + PLAYER.radius + margin
  );
}

/** Moves a value and reflects it between two walls. Returns the new value and direction. */
export function bounce(value: number, delta: number, min: number, max: number): [number, 1 | -1] {
  const next = value + delta;
  if (next < min) return [Math.min(max, 2 * min - next), -1];
  if (next > max) return [Math.max(min, 2 * max - next), -1];
  return [next, 1];
}

export const BOUNCE_AREA = {
  left: 0,
  right: 360,
  top: FIELD.top - 40,
  bottom: 640,
} as const;
