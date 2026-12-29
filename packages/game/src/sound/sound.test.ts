import { BODY_IDS } from '@bms/shared';
import { sampleBoss } from '@bms/shared/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { EFFECTS } from './effects.ts';
import { BARS, composeSong, frequency, STEPS_PER_BAR } from './song.ts';
import { Sound } from './sound.ts';

describe('composeSong', () => {
  it('writes the same song for the same boss, and other songs for other bodies', () => {
    const songs = BODY_IDS.map((body) => composeSong({ ...sampleBoss, body }));
    expect(composeSong({ ...sampleBoss, body: BODY_IDS[0] })).toEqual(songs[0]);
    expect(new Set(songs.map((song) => JSON.stringify(song))).size).toBe(BODY_IDS.length);
  });

  it('fills every bar, gets faster and fuller, and stays in a range that can be heard', () => {
    for (const body of BODY_IDS) {
      const song = composeSong({ ...sampleBoss, body });
      const sizes = song.map(({ drums }) => drums.replaceAll('.', '').length);
      expect(sizes[0]).toBeLessThan(sizes[1] ?? 0);
      expect(sizes[1]).toBeLessThan(sizes[2] ?? 0);
      expect(song[0].beatsPerMinute).toBeLessThan(song[1].beatsPerMinute);
      expect(song[1].beatsPerMinute).toBeLessThan(song[2].beatsPerMinute);
      for (const { lead, chords, bass, drums } of song) {
        expect(drums).toMatch(/^[ksh.]+$/);
        for (const part of [lead, chords, bass, drums]) {
          if (part) expect(part).toHaveLength(BARS * STEPS_PER_BAR);
        }
        for (const note of [...(lead ?? []), ...(chords ?? []), ...bass]) {
          if (note === null) continue;
          expect(frequency(note)).toBeGreaterThan(35);
          expect(frequency(note)).toBeLessThan(2_100);
        }
      }
    }
  });
});

it('keeps effects short, and the one that repeats most the softest', () => {
  const loudness = (name: keyof typeof EFFECTS) =>
    EFFECTS[name].reduce((sum, { volume, length }) => sum + volume * length, 0);
  for (const name of Object.keys(EFFECTS) as (keyof typeof EFFECTS)[]) {
    if (name !== 'boss-hit') expect(loudness(name)).toBeGreaterThan(loudness('boss-hit'));
    for (const { at, length, from, to } of EFFECTS[name]) {
      expect(at + length).toBeLessThan(1.6);
      expect(Math.min(from, to)).toBeGreaterThan(0);
    }
  }
});

/** Counts what the fight asks a browser to play. */
class FakeContext extends EventTarget {
  static last: FakeContext;
  state = 'running';
  currentTime = 0;
  sampleRate = 8;
  destination = {};
  tones = 0;
  constructor() {
    super();
    FakeContext.last = this;
  }
  private node() {
    const param = { value: 0 };
    const calls = ['setTargetAtTime', 'setValueAtTime', 'linearRampToValueAtTime'];
    for (const name of [...calls, 'exponentialRampToValueAtTime']) {
      Object.assign(param, { [name]: () => {} });
    }
    const node = {
      gain: param,
      frequency: param,
      threshold: param,
      ratio: param,
      attack: param,
      release: param,
      connect: (next: unknown) => next,
      disconnect: () => {},
      setPeriodicWave: () => {},
      start: () => {
        this.tones++;
      },
      stop: () => {},
    };
    return node;
  }
  createGain = () => this.node();
  createDynamicsCompressor = () => this.node();
  createBiquadFilter = () => this.node();
  createOscillator = () => this.node();
  createBufferSource = () => this.node();
  createPeriodicWave = () => ({});
  createBuffer = () => ({ getChannelData: () => new Float32Array(8) });
  createMediaStreamDestination = () => ({
    stream: { getAudioTracks: () => [{ clone: () => ({ copy: true }) }] },
  });
  suspend = async () => {
    this.state = 'suspended';
  };
  resume = async () => {
    this.state = 'running';
  };
  close = async () => {
    this.state = 'closed';
  };
}

describe('Sound', () => {
  beforeEach(() => vi.stubGlobal('AudioContext', FakeContext));
  afterEach(() => vi.unstubAllGlobals());

  const started = () => {
    const sound = new Sound(composeSong(sampleBoss), false);
    sound.start();
    return { sound, context: FakeContext.last };
  };
  /** Tones that are planned during one second of fight. */
  const second = (sound: Sound, context: FakeContext) => {
    const before = context.tones;
    for (let i = 0; i < 60; i++) {
      context.currentTime += 1 / 60;
      sound.update();
    }
    return context.tones - before;
  };

  it('plays one song at a time, also after a quick restart', () => {
    const { sound, context } = started();
    const once = second(sound, context);
    expect(once).toBeGreaterThan(8);
    sound.start();
    sound.start();
    expect(second(sound, context)).toBe(once);
    sound.stopMusic();
    expect(second(sound, context)).toBe(0);
  });

  it('waits for sound again when it was paused after it had come on', () => {
    const { sound, context } = started();
    const begin = vi.fn();
    for (let i = 1; i <= 2; i++) {
      context.state = 'suspended';
      sound.whenOn(begin);
      expect(begin).toHaveBeenCalledTimes(i - 1);
      context.state = 'running';
      context.dispatchEvent(new Event('statechange'));
      expect(begin).toHaveBeenCalledTimes(i);
      expect(sound.track()).not.toBeNull();
    }
  });

  it('waits only once for sound that never comes on', () => {
    vi.useFakeTimers();
    try {
      const { sound, context } = started();
      const begin = vi.fn();
      context.state = 'suspended';
      expect(sound.track()).toBeNull();
      sound.whenOn(begin);
      expect(begin).not.toHaveBeenCalled();
      vi.advanceTimersByTime(1_000);
      expect(begin).toHaveBeenCalledTimes(1);
      sound.whenOn(begin);
      expect(begin).toHaveBeenCalledTimes(2);
      context.state = 'running';
      expect(sound.track()).not.toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });

  it('gets fuller in later stages', () => {
    const { sound, context } = started();
    const calm = second(sound, context);
    sound.start();
    sound.setStage(3);
    expect(second(sound, context)).toBeGreaterThan(calm);
  });

  it('does not rush through notes that were missed', () => {
    const { sound, context } = started();
    const normal = second(sound, context);
    context.currentTime += 60;
    expect(second(sound, context)).toBeLessThan(normal * 1.5);
  });

  it('skips effects while sound is off, and repeats of one moment', () => {
    const { sound, context } = started();
    sound.play('dash');
    const one = context.tones;
    sound.play('dash');
    expect(context.tones).toBe(one);
    sound.pause();
    context.currentTime += 1;
    sound.play('dash');
    expect(context.tones).toBe(one);
    sound.resume();
    sound.play('dash');
    expect(context.tones).toBe(one * 2);
  });

  it('goes on after a phone call, but not after a pause by the page', () => {
    const { sound, context } = started();
    context.state = 'interrupted';
    context.dispatchEvent(new Event('statechange'));
    expect(context.state).toBe('running');
    sound.pause();
    context.dispatchEvent(new Event('statechange'));
    expect(context.state).toBe('suspended');
  });

  it('gives each clip its own track, and closes with the game', () => {
    const { sound, context } = started();
    expect(sound.track()).not.toBe(sound.track());
    sound.destroy();
    expect(context.state).toBe('closed');
    expect(second(sound, context)).toBe(0);
    expect(sound.track()).toBeNull();
  });
});

it('keeps the fight going in a browser without sound', () => {
  // Node has no AudioContext.
  const sound = new Sound(composeSong(sampleBoss), false);
  sound.start();
  sound.update();
  sound.play('blast');
  sound.pause();
  sound.resume();
  sound.setMuted(true);
  expect(sound.track()).toBeNull();
  sound.destroy();
});
