import type { GameHandle, MountGameOptions } from '@bms/shared/game';
import * as Phaser from 'phaser';
import { WORLD } from './sim/constants.ts';
import { composeSong } from './sound/song.ts';
import { Sound } from './sound/sound.ts';
import { Controls } from './view/controls.ts';
import { FightScene, type SceneOptions } from './view/scene.ts';

/** Drawing more pixels than this costs frames on phones and is hard to see. */
const MAX_PIXEL_RATIO = 2;

type Internals = Pick<SceneOptions, 'driver' | 'manualClock'>;

export interface InternalHandle extends GameHandle {
  /** Runs steps by hand. Only with `manualClock`. */
  advance(steps: number): void;
}

/** `mountGame` plus the hooks that recordings and tests need. */
export async function mountFight(
  options: MountGameOptions,
  internals: Internals = {},
): Promise<InternalHandle> {
  const { parent, config } = options;
  let destroyed = false;
  /** Set while a fight waits for the sound to come on. */
  let nextSeed: number | null = null;
  /** True when the page paused the game during that wait. */
  let held = false;
  const sound = new Sound(composeSong(config), options.muted ?? false);
  const scene = new FightScene({
    config,
    sound,
    onEvent: (event) => {
      if (!destroyed) options.onEvent(event);
    },
    reducedMotion: options.reducedMotion ?? false,
    ...internals,
  });

  const ratio = () => Math.min(window.devicePixelRatio || 1, MAX_PIXEL_RATIO);
  const size = () => ({
    width: Math.max(1, Math.round(parent.clientWidth * ratio())),
    height: Math.max(1, Math.round(parent.clientHeight * ratio())),
  });
  const game = new Phaser.Game({
    type: Phaser.AUTO,
    parent,
    ...size(),
    scale: { mode: Phaser.Scale.NONE },
    // Pixel art has hard edges. Smoothing them made drawing without a graphics card 1.6 times slower.
    render: { antialiasGL: false },
    banner: false,
    // Phaser's own sound needs files. Ours is in `sound`.
    audio: { noAudio: true },
    input: { mouse: false, touch: false, keyboard: false, gamepad: false },
    autoFocus: false,
  });
  let controls: Controls | null = null;
  let observer: ResizeObserver | null = null;

  const destroy = () => {
    if (destroyed) return;
    destroyed = true;
    observer?.disconnect();
    controls?.destroy();
    sound.destroy();
    // Browsers allow only a few WebGL contexts, and free unused ones late.
    if (game.renderer instanceof Phaser.Renderer.WebGL.WebGLRenderer) {
      const { gl } = game.renderer;
      game.events.once(Phaser.Core.Events.DESTROY, () => {
        gl.getExtension('WEBGL_lose_context')?.loseContext();
      });
    }
    game.destroy(true);
  };

  try {
    await new Promise<void>((resolve) => game.events.once(Phaser.Core.Events.READY, resolve));
    const { canvas } = game;
    // Phaser sizes the canvas in device pixels. CSS fits it to the page.
    Object.assign(canvas.style, { display: 'block', width: '100%', height: '100%' });
    controls = new Controls(canvas, (clientX, clientY) => {
      const box = canvas.getBoundingClientRect();
      const zoom = Math.min(box.width / WORLD.width, box.height / WORLD.height);
      return {
        x: (clientX - box.left - box.width / 2) / zoom + WORLD.width / 2,
        y: (clientY - box.top - box.height / 2) / zoom + WORLD.height / 2,
      };
    });
    scene.controls = controls;
    const drawn = new Promise<void>((resolve) => {
      game.events.once(Phaser.Core.Events.POST_RENDER, () => resolve());
    });
    game.scene.add('fight', scene, true);
    await drawn;

    observer = new ResizeObserver(() => {
      const { width, height } = size();
      game.scale.resize(width, height);
      Object.assign(canvas.style, { width: '100%', height: '100%' });
    });
    observer.observe(parent);

    const begin = () => {
      // A second call while waiting for the sound wins, and there is still only one fight.
      if (destroyed || held || nextSeed === null) return;
      const seed = nextSeed;
      nextSeed = null;
      scene.begin(seed);
    };
    return {
      start(seed) {
        if (destroyed) return;
        // First, so that a recording which begins with the fight has a sound track to take.
        sound.start();
        nextSeed = seed;
        held = false;
        if (internals.manualClock) begin();
        else sound.whenOn(begin);
      },
      pause() {
        held = nextSeed !== null;
        scene.setPaused(true);
        sound.pause();
      },
      resume() {
        held = false;
        scene.setPaused(false);
        sound.resume();
        if (nextSeed !== null) sound.whenOn(begin);
      },
      setMuted: (muted) => sound.setMuted(muted),
      setReducedMotion(reduced) {
        scene.reducedMotion = reduced;
      },
      captureStream() {
        const stream = destroyed ? null : (canvas.captureStream?.(30) ?? null);
        const track = stream && sound.track();
        if (track) stream.addTrack(track);
        return stream;
      },
      destroy,
      advance: (steps) => scene.advance(steps),
    };
  } catch (error) {
    destroy();
    throw error;
  }
}
