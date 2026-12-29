export type EffectName =
  | 'attack'
  | 'fire'
  | 'boss-hit'
  | 'shot-down'
  | 'blast'
  | 'slam'
  | 'dash'
  | 'counter'
  | 'player-hit'
  | 'stage'
  | 'last-stand'
  | 'win'
  | 'lose'
  | 'drop'
  | 'land'
  | 'merge'
  | 'big-merge'
  | 'too-full';

/** One sound: a tone that slides from one pitch to another, or a burst of noise. */
export interface Blip {
  wave: 'pulse' | 'thin' | 'triangle' | 'noise';
  /** Pitch in hertz. For noise it is where the filter sits. */
  from: number;
  to: number;
  /** Seconds. */
  at: number;
  length: number;
  volume: number;
}

const blip = (
  wave: Blip['wave'],
  from: number,
  to: number,
  length: number,
  volume: number,
  at = 0,
): Blip => ({ wave, from, to, at, length, volume });

/** Notes one after another. */
const run = (wave: Blip['wave'], notes: readonly number[], each: number, volume: number) =>
  notes.map((hz, i) =>
    blip(wave, hz, hz, each * (i === notes.length - 1 ? 4 : 1.1), volume, i * each),
  );

export const EFFECTS: Readonly<Record<EffectName, readonly Blip[]>> = {
  // Two short beeps: look at the warning.
  attack: [blip('thin', 660, 660, 0.06, 0.16), blip('thin', 880, 880, 0.09, 0.16, 0.08)],
  fire: [blip('pulse', 420, 130, 0.1, 0.13), blip('noise', 2_400, 700, 0.07, 0.1)],
  // Ten times a second, so it must stay soft.
  'boss-hit': [blip('triangle', 320, 190, 0.045, 0.13)],
  'shot-down': [blip('thin', 520, 1_250, 0.09, 0.15), blip('noise', 3_000, 1_200, 0.08, 0.12)],
  blast: [blip('noise', 1_300, 110, 0.32, 0.3), blip('triangle', 130, 42, 0.24, 0.3)],
  slam: [blip('noise', 900, 60, 0.5, 0.42), blip('triangle', 110, 30, 0.42, 0.5)],
  dash: [blip('noise', 700, 5_200, 0.15, 0.16), blip('thin', 330, 990, 0.12, 0.1)],
  counter: run('pulse', [660, 880, 1_320], 0.05, 0.17),
  'player-hit': [
    blip('pulse', 300, 55, 0.34, 0.34),
    blip('noise', 1_800, 160, 0.26, 0.3),
    blip('triangle', 150, 40, 0.3, 0.4),
  ],
  stage: [
    blip('noise', 260, 4_200, 0.6, 0.22),
    blip('pulse', 82, 330, 0.62, 0.22),
    blip('thin', 165, 660, 0.62, 0.12, 0.05),
  ],
  'last-stand': [0, 0.2, 0.4].flatMap((at) => [
    blip('pulse', 740, 740, 0.09, 0.17, at),
    blip('pulse', 554, 554, 0.09, 0.17, at + 0.1),
  ]),
  win: [
    ...run('pulse', [523, 659, 784, 1_047, 784, 1_047], 0.11, 0.24),
    ...run('triangle', [131, 131, 196, 262, 196, 262], 0.11, 0.34),
    blip('noise', 5_000, 300, 0.7, 0.24),
  ],
  lose: [
    ...run('pulse', [392, 370, 349, 262], 0.17, 0.22),
    ...run('triangle', [98, 92, 87, 65], 0.17, 0.36),
  ],
  // The merge game.
  drop: [blip('thin', 520, 260, 0.09, 0.14)],
  land: [blip('triangle', 150, 70, 0.08, 0.3)],
  // Played higher for each level.
  merge: [blip('pulse', 330, 495, 0.09, 0.2), blip('thin', 660, 990, 0.12, 0.14, 0.05)],
  'big-merge': [
    ...run('pulse', [262, 330, 392], 0.06, 0.2),
    blip('noise', 1_600, 200, 0.22, 0.2),
    blip('triangle', 130, 65, 0.24, 0.34),
  ],
  'too-full': [blip('pulse', 440, 440, 0.07, 0.15), blip('pulse', 330, 330, 0.1, 0.15, 0.1)],
};
