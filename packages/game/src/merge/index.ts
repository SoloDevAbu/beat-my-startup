import type { MergeConfig, MergeMove, MergeStats } from '@bms/shared';
import type { GameHandle } from '@bms/shared/game';
import { loadMergeSet } from '@bms/shared/merge-sets';
import { DT, WORLD } from '../sim/constants.ts';
import { composeSong } from '../sound/song.ts';
import { Sound } from '../sound/sound.ts';
import { MergeControls } from './controls.ts';
import { LINE, MERGE_RULES_VERSION, type MergeInput, MergeSim, type MergeSimEvent } from './sim.ts';
import { MergeView } from './view.ts';

export type MergeEvent =
  | { type: 'started'; seed: number }
  /** `moves` lets the server play the game again and check the result. */
  | { type: 'ended'; stats: MergeStats; moves: readonly MergeMove[]; rules: number }
  | { type: 'failed'; message: string };

export interface MountMergeOptions {
  /** The canvas fills this element and follows its size. */
  parent: HTMLElement;
  config: MergeConfig;
  onEvent: (event: MergeEvent) => void;
  muted?: boolean;
  reducedMotion?: boolean;
  /** Plays instead of a person, for tests and recordings. */
  driver?: (sim: MergeSim) => MergeInput;
}

/** Drawing more pixels than this costs frames on phones and is hard to see. */
const MAX_PIXEL_RATIO = 2;
/** After a slow frame the game goes on from here instead of rushing. */
const MAX_FRAME_SECONDS = 0.1;
/** The last moment stays on the screen, so that everyone sees why the game ended. */
const END_SECONDS = 1.1;

/** The merge game, with the same handle as the boss fight. */
export async function mountMerge(options: MountMergeOptions): Promise<GameHandle> {
  const { parent, config, driver } = options;
  const set = await loadMergeSet(config.set);
  const canvas = document.createElement('canvas');
  Object.assign(canvas.style, { display: 'block', width: '100%', height: '100%' });
  parent.append(canvas);
  const sound = new Sound(
    composeSong({ body: config.song, bossName: config.productName, arena: config.arena }),
    options.muted ?? false,
  );

  let destroyed = false;
  let paused = false;
  let playing = false;
  let nextSeed: number | null = null;
  let frame = 0;
  let last = 0;
  let behind = 0;
  let ending = 0;
  let warned = false;
  let sim = new MergeSim(0, config.difficulty);
  let view: MergeView;
  let controls: MergeControls;
  let observer: ResizeObserver | null = null;

  const destroy = () => {
    if (destroyed) return;
    destroyed = true;
    cancelAnimationFrame(frame);
    observer?.disconnect();
    controls?.destroy();
    sound.destroy();
    canvas.remove();
  };

  const hear = (event: MergeSimEvent) => {
    if (event.type === 'drop') sound.play('drop');
    if (event.type === 'land' && event.speed > 250) sound.play('land');
    if (event.type === 'merge') {
      sound.play(event.level >= 5 ? 'big-merge' : 'merge', 2 ** ((event.level - 2) / 6));
      sound.setStage(sim.bestLevel >= 6 ? 3 : sim.bestLevel >= 4 ? 2 : 1);
    }
    if (event.type === 'end') {
      sound.stopMusic();
      sound.play(event.outcome);
    }
  };

  const step = () => {
    if (playing && !sim.outcome) {
      sim.step(driver?.(sim) ?? controls.read(sim.handX, sim.wait === 0));
      for (const event of sim.events) {
        view.show(event);
        hear(event);
      }
      if (sim.danger > 0 && !warned) sound.play('too-full');
      warned = sim.danger > 0;
    }
    view.step(sim);
    if (!playing || !sim.outcome) return;
    controls.setEnabled(false);
    ending += DT;
    if (ending < END_SECONDS) return;
    playing = false;
    options.onEvent({
      type: 'ended',
      stats: sim.stats(),
      moves: sim.moves,
      rules: MERGE_RULES_VERSION,
    });
  };

  const loop = (now: number) => {
    if (destroyed) return;
    frame = requestAnimationFrame(loop);
    const passed = Math.min(MAX_FRAME_SECONDS, (now - last) / 1_000);
    last = now;
    try {
      if (!paused) {
        behind += passed;
        while (behind >= DT) {
          behind -= DT;
          step();
        }
        if (playing) sound.update();
      }
      if (!destroyed) view.draw(sim, playing);
    } catch (error) {
      destroy();
      options.onEvent({ type: 'failed', message: String(error) });
    }
  };

  const begin = () => {
    // A second call while waiting for the sound wins, and there is still only one game.
    if (destroyed || paused || nextSeed === null) return;
    const seed = nextSeed;
    nextSeed = null;
    sim = new MergeSim(seed, config.difficulty);
    view.reset();
    ending = 0;
    behind = 0;
    warned = false;
    playing = true;
    controls.setEnabled(true);
    options.onEvent({ type: 'started', seed });
  };

  try {
    view = new MergeView(
      canvas,
      config,
      set,
      LINE[config.difficulty],
      options.reducedMotion ?? false,
    );
    controls = new MergeControls(canvas, (clientX) => {
      const box = canvas.getBoundingClientRect();
      const zoom = Math.min(box.width / WORLD.width, box.height / WORLD.height);
      return (clientX - box.left - box.width / 2) / zoom + WORLD.width / 2;
    });
    const resize = () => {
      const ratio = Math.min(window.devicePixelRatio || 1, MAX_PIXEL_RATIO);
      canvas.width = Math.max(1, Math.round(parent.clientWidth * ratio));
      canvas.height = Math.max(1, Math.round(parent.clientHeight * ratio));
      // A new size clears the canvas.
      view.draw(sim, playing);
    };
    resize();
    observer = new ResizeObserver(resize);
    observer.observe(parent);
    frame = requestAnimationFrame((now) => {
      last = now;
      loop(now);
    });
  } catch (error) {
    destroy();
    throw error;
  }

  return {
    start(seed) {
      if (destroyed) return;
      sound.start();
      nextSeed = seed;
      paused = false;
      // The old game must not go on while the sound comes on.
      playing = false;
      sound.whenOn(begin);
    },
    pause() {
      paused = true;
      controls.setEnabled(false);
      sound.pause();
    },
    resume() {
      paused = false;
      if (playing && !sim.outcome) controls.setEnabled(true);
      sound.resume();
      if (nextSeed !== null) sound.whenOn(begin);
    },
    setMuted: (muted) => sound.setMuted(muted),
    setReducedMotion(reduced) {
      view.reducedMotion = reduced;
    },
    captureStream() {
      const stream = destroyed ? null : (canvas.captureStream?.(30) ?? null);
      const track = stream && sound.track();
      if (track) stream.addTrack(track);
      return stream;
    },
    destroy,
  };
}
