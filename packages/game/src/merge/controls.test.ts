import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { MergeControls } from './controls.ts';

let canvas: EventTarget & { style: Record<string, string> };
let controls: MergeControls;

/** One world unit is one pixel in these tests. */
function pointer(type: string, id: number, x: number, pointerType = 'touch') {
  const event = Object.assign(new Event(type), {
    pointerId: id,
    clientX: x,
    pointerType,
    button: 0,
  });
  (type === 'pointerdown' ? canvas : window).dispatchEvent(event);
}
const key = (type: 'keydown' | 'keyup', code: string) =>
  window.dispatchEvent(Object.assign(new Event(type, { cancelable: true }), { code }));

beforeEach(() => {
  vi.stubGlobal('window', new EventTarget());
  vi.stubGlobal('HTMLElement', class {});
  canvas = Object.assign(new EventTarget(), { style: {} });
  controls = new MergeControls(canvas as unknown as HTMLCanvasElement, (x) => x);
  controls.setEnabled(true);
});
afterEach(() => {
  controls.destroy();
  vi.unstubAllGlobals();
});

it('aims while the thumb is down and drops when it lets go', () => {
  pointer('pointerdown', 1, 100);
  pointer('pointermove', 1, 140);
  expect(controls.read(180, true)).toEqual({ aim: 140, drop: false });
  pointer('pointerup', 1, 150);
  expect(controls.read(140, true)).toEqual({ aim: 150, drop: true });
  expect(controls.read(150, true).drop).toBe(false);
});

it('keeps the place of a drop that has to wait, also when the next one is already aimed', () => {
  pointer('pointerdown', 1, 80);
  pointer('pointerup', 1, 80);
  expect(controls.read(180, false).drop).toBe(false);
  pointer('pointerdown', 2, 300);
  expect(controls.read(80, true)).toEqual({ aim: 80, drop: true });
  expect(controls.read(80, true)).toEqual({ aim: 300, drop: false });
});

it('does not drop when the browser takes the touch away, or for a second finger', () => {
  pointer('pointerdown', 1, 80);
  pointer('pointerdown', 2, 200);
  pointer('pointerup', 2, 200);
  pointer('pointercancel', 1, 80);
  expect(controls.read(180, true).drop).toBe(false);
});

it('follows a mouse without a button, and works with the keyboard', () => {
  pointer('pointermove', 1, 222, 'mouse');
  expect(controls.read(180, true)).toEqual({ aim: 222, drop: false });
  key('keydown', 'ArrowLeft');
  expect(controls.read(222, true).aim).toBeCloseTo(216.5);
  key('keyup', 'ArrowLeft');
  key('keydown', 'Space');
  expect(controls.read(216, true)).toEqual({ aim: 216, drop: true });
});

it('ignores everything while it is off', () => {
  controls.setEnabled(false);
  pointer('pointerdown', 1, 80);
  pointer('pointerup', 1, 80);
  key('keydown', 'Space');
  controls.setEnabled(true);
  expect(controls.read(180, true)).toEqual({ aim: null, drop: false });
});
