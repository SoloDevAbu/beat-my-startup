import type { BodyId, BossConfig } from '@bms/shared';
import { Rng } from '../sim/rng.ts';

export const STEPS_PER_BAR = 16;
export const BARS = 8;
const LENGTH = STEPS_PER_BAR * BARS;

/** One instrument: a note number for each sixteenth, or null for silence. 69 is A at 440 Hz. */
export type Part = readonly (number | null)[];

/** What plays in one stage. Each stage adds to the one before. */
export interface Section {
  beatsPerMinute: number;
  lead: Part | null;
  chords: Part | null;
  bass: Part;
  /** k is a kick, s a snare, h a hi-hat and a dot is silence. */
  drums: string;
}
export type Song = readonly [Section, Section, Section];

interface Mood {
  /** Lowest bass note. */
  root: number;
  scale: readonly number[];
  /** The scale step that each bar is built on. */
  bars: readonly number[];
  beatsPerMinute: number;
  drums: string;
}

const MINOR = [0, 2, 3, 5, 7, 8, 10];
const DORIAN = [0, 2, 3, 5, 7, 9, 10];
const PHRYGIAN = [0, 1, 3, 5, 7, 8, 10];
const HARMONIC = [0, 2, 3, 5, 7, 8, 11];

/** Every body has its own key, speed and beat, so that bosses can be told apart by ear. */
const MOODS: Readonly<Record<BodyId, Mood>> = {
  clock: {
    root: 33,
    scale: HARMONIC,
    bars: [0, 5, 3, 4],
    beatsPerMinute: 132,
    drums: 'k.h.s.h.k.h.s.hh',
  },
  hydra: {
    root: 28,
    scale: PHRYGIAN,
    bars: [0, 1, 0, 6],
    beatsPerMinute: 126,
    drums: 'k..hs..kk..hs.h.',
  },
  golem: {
    root: 26,
    scale: MINOR,
    bars: [0, 0, 5, 6],
    beatsPerMinute: 112,
    drums: 'k...s..kk.k.s...',
  },
  blob: {
    root: 31,
    scale: DORIAN,
    bars: [0, 3, 0, 4],
    beatsPerMinute: 120,
    drums: 'k.hks.h.k.hks.hh',
  },
  spider: {
    root: 35,
    scale: HARMONIC,
    bars: [0, 4, 0, 3],
    beatsPerMinute: 138,
    drums: 'k.hhs.hhk.hks.hh',
  },
  ghost: {
    root: 30,
    scale: MINOR,
    bars: [0, 6, 5, 4],
    beatsPerMinute: 116,
    drums: 'k..h..h.s..h..h.',
  },
  robot: {
    root: 29,
    scale: DORIAN,
    bars: [0, 2, 3, 6],
    beatsPerMinute: 134,
    drums: 'k.k.s.h.k.k.s.sh',
  },
  kraken: {
    root: 27,
    scale: PHRYGIAN,
    bars: [0, 5, 1, 0],
    beatsPerMinute: 124,
    drums: 'k..ks.h.k..ks.kh',
  },
};

/** Where notes of a melody start in a bar. */
const RHYTHMS = [
  'x..x..x.x...x...',
  'x...x.x.x.x.....',
  'x.x...x...x.x.x.',
  'x..x..x...x.x...',
  'x.....x.x.x...x.',
] as const;
const BASS_LINES = ['r.r.o.r.r.r.o.r.', 'r..r..o.r..r..f.', 'r.o.r.o.r.o.r.f.'] as const;

/** Writes the music of one boss. The same boss always gets the same song. */
export function composeSong(config: Pick<BossConfig, 'body' | 'bossName' | 'arena'>): Song {
  const mood = MOODS[config.body];
  const rng = new Rng(hash(`${config.bossName}/${config.arena}/${config.body}`));
  /** A note by its place in the scale. Places above 6 are in the next octave. */
  const note = (place: number) => {
    const { scale, root } = mood;
    const octave = Math.floor(place / scale.length);
    return root + octave * 12 + (scale[place - octave * scale.length] ?? 0);
  };
  const steps = (write: (bar: number, step: number, chord: number) => number | null): Part =>
    Array.from({ length: LENGTH }, (_, i) => {
      const bar = Math.floor(i / STEPS_PER_BAR);
      return write(bar, i % STEPS_PER_BAR, mood.bars[bar % mood.bars.length] ?? 0);
    });

  const line = rng.shuffle(BASS_LINES)[0] ?? BASS_LINES[0];
  const bass = steps((_bar, step, chord) => {
    const play = line[step];
    if (play === 'r') return note(chord);
    if (play === 'o') return note(chord + 7);
    return play === 'f' ? note(chord + 4) : null;
  });
  const chords = steps((_bar, step, chord) => {
    const tones = [0, 2, 4, 7, 4, 2];
    return note(chord + 14 + (tones[step % tones.length] ?? 0));
  });

  const [main = '', answer = ''] = rng.shuffle(RHYTHMS);
  // A short tune, repeated over the chords. The answer walks somewhere else.
  const tune = walk(rng, main);
  const reply = walk(rng, answer);
  const melody = (lift: number) =>
    steps((bar, step, chord) => {
      const move = (bar % 4 === 3 ? reply : tune)[step];
      return move === null || move === undefined ? null : note(chord + 21 + lift + move);
    });

  const { beatsPerMinute, drums } = mood;
  const beat = drums.repeat(BARS);
  const calm = [...beat].map((hit, i) => (i % 2 === 0 ? hit : '.')).join('');
  // A roll at the end of every fourth bar.
  const fill = 's.ss';
  const wild = [...beat]
    .map((hit, i) => (i % 64 >= 60 ? (fill[i % 4] ?? '.') : hit === '.' ? 'h' : hit))
    .join('');
  return [
    { beatsPerMinute, lead: null, chords, bass, drums: calm },
    { beatsPerMinute: beatsPerMinute * 1.06, lead: melody(0), chords, bass, drums: beat },
    { beatsPerMinute: beatsPerMinute * 1.16, lead: melody(2), chords, bass, drums: wild },
  ];
}

/** Steps through the scale: mostly to a neighbor, and back to the chord on strong beats. */
function walk(rng: Rng, rhythm: string): (number | null)[] {
  let at = 0;
  return [...rhythm].map((hit, i) => {
    if (hit !== 'x') return null;
    if (i % 8 === 0) at = rng.shuffle([0, 2, 4])[0] ?? 0;
    else at = Math.min(6, Math.max(-2, at + rng.sign() * (rng.next() < 0.7 ? 1 : 2)));
    return at;
  });
}

export const frequency = (note: number) => 440 * 2 ** ((note - 69) / 12);

function hash(text: string): number {
  let h = 2_166_136_261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16_777_619);
  return h >>> 0;
}
