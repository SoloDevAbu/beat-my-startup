import { DEMO_MERGES } from '@bms/shared/demo-merges';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { type MergeEvent, mountMerge } from './index.ts';
import type { MergeInput } from './sim.ts';

/** A page without a screen: every drawing call does nothing, and the test moves the clock. */
let frames: FrameRequestCallback[];
let now: number;
let children: Set<unknown>;
let events: MergeEvent[];

function run(seconds: number) {
  for (let i = 0; i < seconds * 60; i++) {
    now += 1_000 / 60;
    const due = frames;
    frames = [];
    for (const frame of due) frame(now);
  }
}

function fakeCanvas() {
  const context: object = new Proxy(
    {},
    {
      get: (_, name) => {
        if (name === 'createImageData') {
          return (w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4) });
        }
        if (name === 'measureText') return () => ({ width: 10 });
        if (/create\w+Gradient/.test(String(name))) return () => ({ addColorStop() {} });
        return () => undefined;
      },
      set: () => true,
    },
  );
  const canvas = Object.assign(new EventTarget(), {
    style: {},
    width: 0,
    height: 0,
    getContext: () => context,
    getBoundingClientRect: () => ({ left: 0, top: 0, width: 360, height: 640 }),
    remove: () => children.delete(canvas),
  });
  return canvas;
}

beforeEach(() => {
  frames = [];
  now = 0;
  children = new Set();
  events = [];
  vi.stubGlobal('window', Object.assign(new EventTarget(), { devicePixelRatio: 1 }));
  vi.stubGlobal('HTMLElement', class {});
  vi.stubGlobal('document', { createElement: fakeCanvas });
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
      disconnect() {}
    },
  );
  vi.stubGlobal('requestAnimationFrame', (frame: FrameRequestCallback) => frames.push(frame));
  vi.stubGlobal('matchMedia', () => ({ matches: false }));
  vi.stubGlobal('cancelAnimationFrame', () => {});
});
afterEach(() => vi.unstubAllGlobals());

/** Without a driver nobody plays. */
const mount = (driver?: () => MergeInput) =>
  mountMerge({
    parent: {
      clientWidth: 360,
      clientHeight: 640,
      append: (child: unknown) => children.add(child),
    } as unknown as HTMLElement,
    config: DEMO_MERGES.productivity.config,
    onEvent: (event) => events.push(event),
    ...(driver && { driver }),
  });
/** Fills the box in about half a minute. */
const pile = () => ({ aim: 180, drop: true });

it('plays until the box is too full, tells the page once, and starts again', async () => {
  const game = await mount(pile);
  run(1);
  expect(events).toEqual([]);
  game.start(7);
  expect(events).toEqual([{ type: 'started', seed: 7 }]);
  run(120);
  expect(events.map(({ type }) => type)).toEqual(['started', 'ended']);
  const first = events[1];
  game.start(7);
  run(120);
  expect(events.map(({ type }) => type)).toEqual(['started', 'ended', 'started', 'ended']);
  expect(events[3]).toEqual(first);
  game.destroy();
});

it('stands still during a pause, and goes on from there', async () => {
  const reference = await mount(pile);
  reference.start(3);
  run(120);
  const whole = events.pop();
  reference.destroy();

  const game = await mount(pile);
  game.start(3);
  run(5);
  game.pause();
  events = [];
  run(300);
  expect(events).toEqual([]);
  game.resume();
  run(120);
  expect(events).toEqual([whole]);
  game.destroy();
});

it('drops the old game when the page starts a new one halfway', async () => {
  const game = await mount(pile);
  game.start(1);
  run(5);
  game.start(2);
  run(120);
  const ended = events.filter((event) => event.type === 'ended');
  expect(ended).toHaveLength(1);
  game.destroy();
});

it('leaves nothing behind', async () => {
  const game = await mount(pile);
  expect(children.size).toBe(1);
  game.start(1);
  run(1);
  game.destroy();
  expect(children.size).toBe(0);
  events = [];
  run(120);
  game.start(2);
  run(5);
  expect(events).toEqual([]);
  expect(frames).toEqual([]);
});
