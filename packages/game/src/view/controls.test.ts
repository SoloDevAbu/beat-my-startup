import { sampleBoss } from '@bms/shared/testing';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { createFight } from '../sim/fight.ts';
import { Controls } from './controls.ts';

const fight = createFight(sampleBoss, 1);
let canvas: EventTarget & { style: Record<string, string> };
let controls: Controls;

/** One world unit is one pixel in these tests. */
function pointer(type: string, id: number, x: number, y: number, at = 0, pointerType = 'touch') {
  const event = new Event(type);
  const fields = { pointerId: id, clientX: x, clientY: y, pointerType, timeStamp: at };
  for (const [key, value] of Object.entries(fields)) Object.defineProperty(event, key, { value });
  (type === 'pointerdown' ? canvas : window).dispatchEvent(event);
}

function key(type: 'keydown' | 'keyup', code: string): Event {
  const event = Object.assign(new Event(type, { cancelable: true }), { code });
  window.dispatchEvent(event);
  return event;
}

beforeEach(() => {
  vi.stubGlobal('window', new EventTarget());
  vi.stubGlobal('HTMLElement', class {});
  canvas = Object.assign(new EventTarget(), { style: {} });
  controls = new Controls(canvas as unknown as HTMLCanvasElement, (x, y) => ({ x, y }));
  controls.setEnabled(true);
});
afterEach(() => {
  controls.destroy();
  vi.unstubAllGlobals();
});

it('moves with a drag, without a dash and without jumping to the thumb', () => {
  pointer('pointerdown', 1, 50, 600);
  expect(controls.read(fight)).toEqual({ moveX: 0, moveY: 0, dash: false });
  pointer('pointermove', 1, 70, 600);
  const move = controls.read(fight);
  expect(move.moveX).toBeGreaterThanOrEqual(20);
  expect(move.moveX).toBeLessThan(30);
  pointer('pointerup', 1, 70, 600, 100);
  expect(controls.read(fight).dash).toBe(false);
});

it('dashes once for a short tap, and not for a long press', () => {
  pointer('pointerdown', 1, 50, 600, 0);
  pointer('pointerup', 1, 52, 600, 90);
  expect(controls.read(fight).dash).toBe(true);
  expect(controls.read(fight).dash).toBe(false);
  pointer('pointerdown', 1, 50, 600, 1_000);
  pointer('pointerup', 1, 50, 600, 1_900);
  expect(controls.read(fight).dash).toBe(false);
});

it('dashes when a second finger touches during a drag', () => {
  pointer('pointerdown', 1, 50, 600);
  pointer('pointerdown', 2, 300, 600);
  expect(controls.read(fight).dash).toBe(true);
});

it('follows the mouse and dashes on a click', () => {
  pointer('pointermove', 9, fight.player.x + 40, fight.player.y, 0, 'mouse');
  pointer('pointerdown', 9, fight.player.x + 40, fight.player.y, 0, 'mouse');
  expect(controls.read(fight)).toEqual({ moveX: 40, moveY: 0, dash: true });
});

it('moves with keys at the same speed in every direction', () => {
  key('keydown', 'ArrowLeft');
  const straight = controls.read(fight);
  key('keydown', 'KeyW');
  const diagonal = controls.read(fight);
  expect(straight.moveX).toBeLessThan(0);
  expect(Math.hypot(diagonal.moveX, diagonal.moveY)).toBeCloseTo(-straight.moveX);
  key('keyup', 'ArrowLeft');
  key('keyup', 'KeyW');
  expect(controls.read(fight)).toEqual({ moveX: 0, moveY: 0, dash: false });
});

it('leaves keys to the page and remembers nothing while it is off', () => {
  controls.setEnabled(false);
  expect(key('keydown', 'Space').defaultPrevented).toBe(false);
  pointer('pointerdown', 1, 50, 600, 0);
  pointer('pointerup', 1, 50, 600, 50);
  controls.setEnabled(true);
  expect(controls.read(fight)).toEqual({ moveX: 0, moveY: 0, dash: false });
  expect(key('keydown', 'Space').defaultPrevented).toBe(true);
});
