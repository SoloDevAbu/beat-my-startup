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

describe('Sound without a working browser', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('stays silent instead of breaking the fight', () => {
    // Node has no AudioContext, like a browser that blocks sound.
    const sound = new Sound(composeSong(sampleBoss), false);
    sound.start();
    sound.setStage(3);
    sound.play('blast');
    sound.pause();
    sound.resume();
    sound.setMuted(true);
    expect(sound.track()).toBeNull();
    sound.stopMusic();
    sound.destroy();
    expect(vi.getTimerCount()).toBe(0);
  });
});
