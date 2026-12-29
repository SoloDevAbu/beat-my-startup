import type { BodyId, Palette } from '@bms/shared';
import { type BossColors, bossColors } from './color.ts';
import { INK, PAPER, type Picture, type Ramp, Sculpture } from './sculpture.ts';

/** Pixels in a boss picture. The fight draws each one as 2 x 2 world units. */
export const BOSS_SIZE = 72;

export interface Pose {
  /** Position in the idle loop, from 0 to 1. */
  time: number;
  stage: 1 | 2 | 3;
  /** The mouth is open while the boss prepares an attack. */
  open: boolean;
}

/** Where a pupil sits when the boss looks straight ahead, from the middle of the picture. */
export interface Eye {
  x: number;
  y: number;
  /** Width of the pupil in pixels. */
  size: number;
  color: number;
}

type Draw = (s: Sculpture, c: BossColors, pose: Pose) => Eye[];

const GLOW: Ramp = [0x7a1226, 0xc4293c, 0xff4d5e, 0xff8f5a, 0xffe08a];
const MOUTH = 0x3a0d1d;
const TAU = Math.PI * 2;
const SIDES = [-1, 1] as const;

const wave = (time: number, shift = 0) => Math.sin((time + shift) * TAU);

/** A white eye with a brow that drops as the boss gets angrier. */
function eye(
  s: Sculpture,
  x: number,
  y: number,
  r: number,
  side: number,
  stage: number,
  lid: Ramp,
) {
  s.ball(x, y, r, r, stage === 3 ? [0xd98a4a, 0xffc861, 0xffe08a, 0xfff3c2, 0xffffff] : PAPER, {
    light: 0.35,
  });
  brow(s, x, y - r, r, side, stage, lid);
  return { x, y: y + 1, size: r >= 5 ? 4 : r >= 3.5 ? 3 : 2, color: INK };
}

function brow(
  s: Sculpture,
  x: number,
  y: number,
  r: number,
  side: number,
  stage: number,
  lid: Ramp,
) {
  const drop = [0, 1, r * 0.7, r * 1.15][stage] ?? 0;
  const outer = x + side * (r + 1.5);
  const inner = x - side * (r + 0.5);
  s.limb([outer, y - 0.5 - drop * 0.35], [inner, y - 1.5 + drop], 1.3, 1.6, lid);
}

/** `width` is half of the mouth. */
function mouth(s: Sculpture, x: number, y: number, width: number, { open, stage }: Pose) {
  const height = open ? 3.6 + stage * 0.7 : 1.2 + stage * 0.4;
  s.ball(x, y, width, height, [MOUTH, MOUTH, MOUTH, MOUTH, MOUTH]);
  if (open) s.ball(x, y + height * 0.55, width * 0.5, height * 0.35, GLOW, { outline: false });
  const teeth = stage === 1 ? 2 : stage === 2 ? 4 : 5;
  for (let i = 0; i < teeth; i++) {
    const tx = x - width * 0.72 + (width * 1.44 * i) / (teeth - 1);
    const long = open ? 2 + Number(stage > 1) : 1;
    for (let d = 0; d < long; d++) {
      s.dot(tx - 0.5, y - height + 1 + d, 0xfff3e2);
      if (d < long - 1) s.dot(tx + 0.5, y - height + 1 + d, 0xc4b5a6);
    }
  }
}

/** Glowing cracks. Each one is a list of points. */
function crack(s: Sculpture, points: readonly (readonly [number, number])[], hot: boolean) {
  points.slice(1).forEach(([x, y], i) => {
    const [px, py] = points[i] ?? [x, y];
    s.line(px, py, x, y, hot ? 0xffb45a : INK);
    if (hot) s.line(px + 1, py, x + 1, y, 0xff4d5e);
  });
}

const clock: Draw = (s, c, pose) => {
  const { stage, time } = pose;
  const tick = Math.round(wave(time));
  const shake = stage === 1 ? 0 : Math.round(wave(time * 2) * (stage - 1));
  // Feet
  for (const side of SIDES) {
    s.limb([side * 12, 18], [side * 18, 28], 2.6, 2, c.second);
    s.ball(side * 19, 29, 4, 2.5, c.second);
  }
  // Bells with a hammer between them
  s.limb([shake, -23], [shake * 2 + tick, -31], 1.3, 1.3, c.second);
  s.ball(shake * 2 + tick, -31, 3, 2.4, c.trim);
  for (const side of SIDES) {
    s.limb([side * 12, -18], [side * 15, -23], 2, 2, c.second);
    s.ball(side * 16 + shake, -25, 8, 6.2, c.trim);
    s.block(side * 16 + shake - 8, -23, 16, 2, c.trim, { light: -0.5 });
  }
  // Case and face
  s.ball(0, 0, 24, 24, c.main);
  s.ball(0, 0, 19, 19, PAPER, { light: 0.25 });
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * TAU;
    const r = i % 3 === 0 ? 15 : 16.4;
    s.line(Math.sin(a) * r, Math.cos(a) * r, Math.sin(a) * 17, Math.cos(a) * 17, c.second[1], 1);
  }
  // Hands that show less time left with every stage
  const late = 0.12 + tick * 0.1;
  const hour = [0, -0.95, -0.6, -0.25][stage] ?? 0;
  s.limb([0, -4], [Math.sin(hour) * 11, -4 - Math.cos(hour) * 9], 1, 0.8, c.second, { flat: 0 });
  s.limb([0, -4], [Math.sin(late) * 13, -4 - Math.cos(late) * 12], 0.8, 0.6, GLOW, { flat: 2 });
  const eyes = SIDES.map((side) => eye(s, side * 8, -1, 5, side, stage, c.second));
  s.ball(0, -4, 1.6, 1.6, c.trim);
  mouth(s, 0, 10, 7.5, pose);
  if (stage > 1)
    crack(
      s,
      [
        [19, -10],
        [13, -9],
        [15, -5],
        [11, -3],
      ],
      false,
    );
  if (stage > 2) {
    crack(
      s,
      [
        [-20, 6],
        [-14, 7],
        [-15, 11],
        [-10, 14],
      ],
      true,
    );
    // A spring has jumped out
    for (let i = 0; i < 5; i++) s.ball(24 + i * 1.7, 6 - i * 3 + shake, 2.6, 1.2, c.trim);
  }
  return eyes;
};

const hydra: Draw = (s, c, pose) => {
  const { stage, time } = pose;
  const eyes: Eye[] = [];
  const head = (hx: number, hy: number, size: number, side: number, main: boolean) => {
    // Fins behind the head
    for (const n of [-1, 0, 1]) {
      const tip = [hx + n * size * 0.9 - side * size * 0.5, hy - size * 1.75] as const;
      s.poly([[hx + n * 4 - 3, hy - size * 0.5], tip, [hx + n * 4 + 3, hy - size * 0.5]], c.trim);
    }
    s.ball(hx, hy, size, size * 0.9, c.main);
    s.ball(hx + side * size * 0.45, hy + size * 0.5, size * 0.85, size * 0.6, c.main);
    if (main) {
      eyes.push(...SIDES.map((e) => eye(s, hx + e * 5, hy - 2, 4, e, stage, c.main)));
      mouth(s, hx, hy + 7, 6.5, pose);
      for (const e of SIDES) s.dot(hx + e * 2, hy + 2.5, INK);
      return;
    }
    eyes.push(eye(s, hx + side * 1.5, hy - 2, 3.4, side, stage, c.main));
    const jaw = pose.open ? 3 : 1;
    const mx = hx + side * size * 0.55;
    s.ball(mx, hy + size * 0.6, size * 0.62, jaw, [MOUTH, MOUTH, MOUTH, MOUTH, MOUTH]);
    for (const e of [-2, 2]) s.dot(mx + e, hy + size * 0.6 - jaw + 0.5, 0xfff3e2);
  };
  const sway = (shift: number) => wave(time, shift) * 2;
  // Back necks grow in with every stage
  if (stage > 2) {
    for (const side of SIDES) {
      const x = side * 17 + sway(0.2);
      s.chain(
        [
          [side * 6, 14],
          [side * 20, 2],
          [x, -17],
        ],
        4,
        3,
        c.main,
      );
      head(x, -20 + sway(side * 0.2), 6, side, false);
    }
  }
  const low = stage === 1 ? 6 : 2;
  for (const side of SIDES) {
    const y = low + sway(side * 0.25);
    s.chain(
      [
        [side * 8, 20],
        [side * 22, 20],
        [side * 26, y + 5],
      ],
      6,
      4,
      c.main,
    );
    head(side * 26, y, 7, side, false);
  }
  // Body with a striped belly
  s.ball(0, 22, 17, 12, c.main);
  s.chain(
    [
      [0, 22],
      [sway(0) * 0.5, 6],
      [sway(0), -8],
    ],
    10,
    7.5,
    c.main,
  );
  for (let i = 0; i < 6; i++) {
    const w = 7.5 - i * 0.6;
    s.ball(sway(0) * (i / 6), 27 - i * 5, w, 2.2, c.second, { light: 0.1 });
  }
  for (const side of SIDES) {
    s.ball(side * 14, 31, 6, 3.4, c.main);
    for (const n of [-3, 0, 3]) s.dot(side * 14 + n, 32.5, 0xfff3e2);
  }
  head(sway(0), -13, 12, 0, true);
  return eyes;
};

const golem: Draw = (s, c, pose) => {
  const { stage, time } = pose;
  const lift = wave(time) * 1.5;
  const hot = stage > 1;
  // Legs
  for (const side of SIDES) s.block(side * 11 - 6, 18, 12, 13, c.second);
  // Arms made of boulders
  for (const side of SIDES) {
    const y = lift * side;
    s.ball(side * 25, -7 + y * 0.5, 8, 8, c.main);
    s.ball(side * 28, 5 + y, 5.5, 6, c.second);
    s.ball(side * 28, 16 + y, 7.6, 7.4, c.main);
    for (const n of [-4, -1, 2]) s.line(side * 28 + n, 17 + y, side * 28 + n, 21 + y, c.main[0]);
  }
  // Chest
  s.poly(
    [
      [-20, -12],
      [20, -12],
      [24, -2],
      [15, 21],
      [-15, 21],
      [-24, -2],
    ],
    c.main,
  );
  s.poly(
    [
      [-9, 2],
      [0, -4],
      [9, 2],
      [7, 13],
      [0, 17],
      [-7, 13],
    ],
    c.second,
  );
  const beat = 3.4 + stage * 0.8 + wave(time) * 0.6;
  s.ball(0, 6.5, beat, beat, hot ? GLOW : c.trim, { light: 0.3 });
  // Moss and chips
  s.stamp(-20, -13, ['.gg.ggg.', 'gggggg..', '.g..g...'], { g: c.trim[1] });
  s.line(13, 6, 18, 1, c.main[0]);
  s.line(-17, 6, -12, 12, c.main[0]);
  // Head
  s.poly(
    [
      [-13, -29],
      [10, -31],
      [15, -24],
      [14, -10],
      [-14, -10],
      [-16, -22],
    ],
    c.main,
  );
  s.block(-13, -21, 26, 7, c.second, { flat: 0, outline: false });
  const eyes = SIDES.map((side) => {
    s.ball(side * 6.5, -17.5, 3.6, 3, hot ? GLOW : c.trim, { light: 0.45, outline: false });
    brow(s, side * 6.5, -20, 4, side, stage, c.main);
    return { x: side * 6.5, y: -17, size: 2, color: INK };
  });
  mouth(s, 0, -10, 7, { ...pose, stage: 2 });
  if (stage > 1) {
    crack(
      s,
      [
        [-19, -5],
        [-14, -3],
        [-15, 2],
        [-10, 5],
      ],
      true,
    );
    crack(
      s,
      [
        [8, -30],
        [6, -26],
        [9, -24],
      ],
      true,
    );
  }
  if (stage > 2) {
    crack(
      s,
      [
        [19, -8],
        [14, -4],
        [17, 1],
        [12, 5],
        [14, 12],
      ],
      true,
    );
    crack(
      s,
      [
        [-27, -11],
        [-25, -6],
        [-28, -3],
      ],
      true,
    );
    crack(
      s,
      [
        [27, 11],
        [30, 15],
        [27, 18],
      ],
      true,
    );
    for (const x of [-9, 0, 9]) {
      const y = -33 + wave(time, x / 20) * 1.5;
      s.poly(
        [
          [x - 3, -27],
          [x, y - 2],
          [x + 3, -27],
        ],
        GLOW,
        { light: 0.3 },
      );
    }
  }
  return eyes;
};

const blob: Draw = (s, c, pose) => {
  const { stage, time } = pose;
  const w = wave(time) * 1.4;
  // A puddle with drops around it
  s.ball(0, 27, 31 + w, 6, c.main, { light: -0.25 });
  for (const [x, r] of [
    [-30, 3],
    [29, 4],
    [22, 3],
  ] as const)
    s.ball(x, 27, r + w * 0.3, r, c.main);
  if (stage > 1) {
    s.ball(-20, -9 - w, 7, 8, c.main);
    s.ball(21, -5 + w, 8, 7, c.main);
  }
  if (stage > 2) s.ball(7, -23 - w, 8, 7, c.main);
  s.ball(0, 3 - w * 0.5, 25 + w, 25 - w, c.main);
  s.ball(0, 16, 28 + w, 13, c.main, { outline: false });
  // Darker jelly inside, with things it has swallowed
  s.ball(1, 19, 19, 7, c.main, { outline: false, light: -0.45 });
  const float = wave(time, 0.3) * 1.5;
  s.block(-15, 17 + float, 6, 5, PAPER, { light: -0.3 });
  s.line(-14, 19 + float, -11, 19 + float, c.second[1]);
  s.ball(13, 19 - float, 3, 3, c.trim);
  s.ball(3, 22 + float * 0.5, 2, 2, c.second);
  // Shine and bubbles
  s.ball(-12, -13, 4.5, 3, c.main, { flat: 4, outline: false });
  s.ball(-17, -6, 1.6, 2.2, c.main, { flat: 4, outline: false });
  for (let i = 0; i < 4; i++) {
    const rise = (time + i / 4) % 1;
    s.ball(-9 + i * 7, 14 - rise * 30, 1.5, 1.5, c.main, { flat: 3, outline: false });
  }
  const eyes = [eye(s, -7.5, -3, 6, -1, stage, c.main), eye(s, 9, -4, 4.5, 1, stage, c.main)];
  if (stage > 1) eyes.push(eye(s, 21, -7 + w, 3, 1, 1, c.main));
  if (stage > 2)
    eyes.push(eye(s, 7, -25 - w, 3.2, 1, 1, c.main), eye(s, -20, -11 - w, 2.8, -1, 1, c.main));
  mouth(s, 0, 9, 10, pose);
  // Slime over the brows and chin
  for (const [x, long] of [
    [-20, 5],
    [17, 7],
    [-4, 3],
  ] as const) {
    s.limb([x, 22], [x, 24 + long + w], 2, 1.4, c.main, { outline: false });
  }
  return eyes;
};

const spider: Draw = (s, c, pose) => {
  const { stage, time } = pose;
  // Eight legs that step in turn
  for (const side of SIDES) {
    const legs = [
      [-31, -14, -33, 4],
      [-28, -3, -35, 14],
      [-26, 8, -34, 25],
      [-18, 14, -23, 32],
    ] as const;
    legs.forEach(([kx, ky, fx, fy], i) => {
      const step = wave(time, i * 0.25 + (side > 0 ? 0.5 : 0)) * 1.8;
      const knee = [-side * kx, ky - 6 + step] as const;
      s.chain([[side * 8, 4 + i * 2], knee, [-side * fx, fy + step]], 2.6, 1, c.second);
      s.ball(knee[0], knee[1], 2, 2, c.trim);
    });
  }
  // Abdomen with a mark
  s.ball(0, -14, 19, 17, c.main);
  s.poly(
    [
      [0, -28],
      [5, -21],
      [0, -15],
      [-5, -21],
    ],
    c.trim,
  );
  for (const side of SIDES) {
    s.ball(side * 11, -19, 2.6, 3.4, c.trim);
    if (stage > 1)
      s.poly(
        [
          [side * 13, -25],
          [side * 20, -33],
          [side * 17, -20],
        ],
        c.trim,
      );
  }
  if (stage > 2) {
    crack(
      s,
      [
        [-16, -14],
        [-12, -11],
        [-14, -7],
      ],
      true,
    );
    crack(
      s,
      [
        [15, -13],
        [11, -10],
        [13, -6],
      ],
      true,
    );
    s.poly(
      [
        [-3, -29],
        [0, -36],
        [3, -29],
      ],
      c.trim,
    );
  }
  // Head
  s.ball(0, 9, 16, 13, c.main, { light: 0.06 });
  const eyes = SIDES.map((side) => eye(s, side * 6.5, 7, 5, side, stage, c.second));
  for (const side of SIDES) {
    eyes.push(eye(s, side * 13, 2, 2.5, side, 0, c.second));
    s.ball(side * 3, -1, 1.7, 1.7, stage > 1 ? GLOW : PAPER, { light: 0.4 });
  }
  // Mouth and fangs
  const bite = pose.open ? 4 : 1;
  s.ball(0, 17, 6, 2 + bite * 0.5, [MOUTH, MOUTH, MOUTH, MOUTH, MOUTH]);
  for (const side of SIDES) {
    s.limb([side * (6 + bite * 0.4), 16], [side * (3 + bite * 0.6), 23 + stage], 2.6, 0.8, PAPER);
    s.ball(side * (7 + bite * 0.4), 15, 3, 3, c.second);
  }
  return eyes;
};

const ghost: Draw = (s, c, pose) => {
  const { stage, time } = pose;
  const sway = wave(time) * 2;
  // The tail hangs in waves
  const hem: (readonly [number, number])[] = [];
  const tips = 6;
  for (let i = 0; i <= tips; i++) {
    const x = -22 + (44 * i) / tips;
    const torn = stage > 1 && i % 2 === 0 ? 5 : 0;
    hem.push([x + sway, 29 + wave(time, i / 3) * 2 - torn]);
    if (i < tips) hem.push([x + 44 / tips / 2 + sway, 20 + wave(time, i / 3 + 0.2) * 2]);
  }
  s.poly([[-23, -4], ...hem, [23, -4]], c.main);
  // Arms
  for (const side of SIDES) {
    const y = wave(time, side * 0.2) * 2 - (pose.open ? 9 : 0);
    s.chain(
      [
        [side * 18, 2],
        [side * 27, 5 + y],
        [side * 31, -1 + y],
      ],
      5,
      3,
      c.main,
    );
    for (const n of [-2.5, 0, 2.5])
      s.limb([side * 31 + n, -2 + y], [side * 31 + n * 1.5, -7 + y], 1, 0.7, c.main);
  }
  s.ball(0, -8, 23, 22, c.main);
  s.poly(
    [
      [-21, -4],
      [21, -4],
      [20 + sway, 21],
      [-20 + sway, 21],
    ],
    c.main,
    { outline: false },
  );
  // Folds
  for (const x of [-13, 0, 12]) s.line(x, 12, x + sway, 21, c.main[1], 2);
  s.ball(-12, -20, 5, 3, c.main, { flat: 4, outline: false });
  // A chain with a lock that it drags along
  for (let i = 0; i < 7; i++)
    s.ball(-18 + i * 6, 13 + Math.sin((i / 6) * Math.PI) * 5, 2.6, 1.7, c.trim);
  // Hollow eyes with a light inside
  const dark: Ramp = [0x1a1030, 0x1a1030, 0x1a1030, 0x2b1c48, 0x2b1c48];
  const eyes = SIDES.map((side) => {
    s.ball(side * 8.5, -9, 5.6, 7.4, dark);
    brow(s, side * 8.5, -16, 5, side, stage, c.main);
    return { x: side * 8.5, y: -8, size: 4, color: stage === 3 ? 0xff4d5e : c.trim[3] };
  });
  s.ball(0, 5, pose.open ? 5.5 : 3.6, pose.open ? 7 : 2.4, dark);
  for (const side of SIDES)
    s.ball(side * 16, 1, 2.6, 1.4, c.second, { outline: false, light: 0.4 });
  if (stage > 2) {
    // Cold fire on its head
    for (const [x, h] of [
      [-12, 6],
      [-4, 9],
      [5, 8],
      [12, 5],
    ] as const) {
      const flick = wave(time * 2, x / 9) * 2;
      s.poly(
        [
          [x - 4, -25],
          [x + flick, -28 - h],
          [x + 4, -25],
        ],
        c.trim,
        { light: 0.2 },
      );
    }
  }
  return eyes;
};

const robot: Draw = (s, c, pose) => {
  const { stage, time } = pose;
  const bob = Math.round(wave(time));
  // Legs and treads
  for (const side of SIDES) {
    s.limb([side * 9, 18], [side * 11, 26], 2.4, 2.4, c.second);
    s.block(side * 13 - 8, 25, 16, 7, c.second);
    for (let i = 0; i < 4; i++)
      s.ball(side * 13 - 5.5 + i * 3.7, 28.5, 1.4, 1.4, c.trim, { flat: 1, outline: false });
  }
  // Arms with claws
  for (const side of SIDES) {
    const y = wave(time, side * 0.25) * 2;
    const reach = stage === 3 ? -7 : 0;
    s.chain(
      [
        [side * 18, 4],
        [side * 27, 6 + y],
        [side * 29, 14 + y + reach],
      ],
      2.6,
      2.6,
      c.second,
    );
    s.ball(side * 18, 4, 4.4, 4.4, c.trim);
    s.ball(side * 29, 15 + y + reach, 4.4, 4, c.main);
    const grip = pose.open ? 4.5 : 2.5;
    for (const n of SIDES) {
      s.limb(
        [side * 29 + n * 3, 18 + y + reach],
        [side * 29 + n * grip, 24 + y + reach],
        1.8,
        1,
        c.main,
      );
    }
  }
  // Body with lamps and a dial
  s.block(-15, 1, 30, 19, c.main);
  s.block(-11, 6, 13, 9, c.second, { flat: 0 });
  for (let i = 0; i < 4; i++) {
    const h = 2 + Math.round(2 + wave(time, i * 0.3) * 2);
    s.block(-9.5 + i * 3, 14 - h, 2, h, stage === 3 ? GLOW : c.trim, { flat: 2, outline: false });
  }
  for (const [i, x] of [6, 11].entries()) {
    const on = Math.floor(time * 4 + i) % 2 === 0;
    s.ball(x, 8, 2, 2, on ? GLOW : c.second, { light: 0.4 });
    s.block(x - 2, 13, 4, 2, c.trim, { flat: 1, outline: false });
  }
  // Neck and head
  s.block(-6, -3 + bob, 12, 5, c.second);
  s.limb([12, -26 + bob], [15 + bob, -32 + bob], 1, 1, c.second);
  s.ball(15 + bob, -33 + bob, 2.6, 2.6, stage === 1 ? c.trim : GLOW, { light: 0.3 });
  for (const side of SIDES) s.block(side * 23 - 3, -17 + bob, 6, 9, c.second);
  s.block(-21, -27 + bob, 42, 24, c.main);
  s.block(-17, -24 + bob, 34, 18, c.second, { flat: 0 });
  const glass: Ramp = [0x0e1524, 0x0e1524, 0x15203a, 0x1c2b4a, 0x1c2b4a];
  s.block(-16, -23 + bob, 32, 16, glass, { outline: false, flat: 2 });
  for (let y = -22; y < -8; y += 3) s.line(-16, y + bob, 15, y + bob, 0x0e1524);
  // The face is light on a screen
  const lamp = stage === 3 ? GLOW : c.trim;
  const eyes = SIDES.map((side) => {
    const x = side * 8;
    const drop = (stage - 1) * 2;
    s.block(x - 4, -20 + bob, 8, 7, lamp, { flat: 3, outline: false });
    if (drop > 0) {
      const inner = x - side * 4.5;
      s.poly(
        [
          [x + side * 5, -21 + bob],
          [inner, -21 + bob],
          [inner, -20 + bob + drop * 1.4],
        ],
        glass,
        { flat: 2, outline: false },
      );
    }
    return { x, y: -16 + bob, size: 3, color: 0x0e1524 };
  });
  const teeth = pose.open ? 3 : 1;
  for (let i = 0; i < 8; i++) {
    s.block(-8 + i * 2, -10 + bob - (i % 2 ? teeth : 0), 2, 1 + (i % 2 ? teeth : 0), lamp, {
      flat: 2,
      outline: false,
    });
  }
  s.line(-14, -21 + bob, -10, -23 + bob, 0x5b769f);
  for (const [x, y] of [
    [-19, -25],
    [18, -25],
    [-19, -6],
    [18, -6],
  ] as const)
    s.dot(x, y + bob, c.main[0]);
  if (stage > 1) {
    crack(
      s,
      [
        [16, -23 + bob],
        [12, -19 + bob],
        [14, -16 + bob],
        [10, -13 + bob],
      ],
      false,
    );
    s.line(15, -23 + bob, 11, -19 + bob, 0x8fb0de);
  }
  if (stage > 2) {
    s.poly(
      [
        [-21, -27 + bob],
        [-10, -27 + bob],
        [-21, -19 + bob],
      ],
      c.second,
      { flat: 0 },
    );
    s.line(-18, -25 + bob, -14, -30 + bob, 0xffd23f);
    s.line(-14, -30 + bob, -18, -32 + bob, 0xffd23f);
    s.line(-20, -23 + bob, -25, -26 + bob, 0xff8f5a);
    crack(
      s,
      [
        [14, 2],
        [10, 5],
        [13, 9],
      ],
      true,
    );
  }
  return eyes;
};

const kraken: Draw = (s, c, pose) => {
  const { stage, time } = pose;
  const arm = (side: number, from: number, x: number, y: number, tip: number, shift: number) => {
    const curl = wave(time, shift) * 3;
    s.chain(
      [
        [side * from, 9],
        [side * (from + x) * 0.75, y - 1],
        [side * (from + x) + curl * 0.4, y + 2],
        [side * (from + x + 4) + curl, y - 6],
        [side * (from + x + tip) + curl, y - 10],
      ],
      4.6,
      1.3,
      c.main,
    );
    // Suckers
    for (let i = 0; i < 4; i++)
      s.ball(
        side * (from + x * (0.35 + i * 0.22)),
        y + 0.5 - (i === 3 ? 0.5 : i * 0.2),
        1.2,
        1.2,
        c.trim,
        { outline: false, light: 0.2 },
      );
  };
  for (const side of SIDES) {
    if (stage > 1) arm(side, 12, 14, 4, -2, 0.7);
    arm(side, 12, 15, 17, 2, 0.1 + side * 0.1);
    arm(side, 7, 12, 27, 5, 0.4 + side * 0.1);
  }
  // Mantle with fins and spots
  for (const side of SIDES) {
    const flap = wave(time) * 1.5;
    s.poly(
      [
        [side * 12, -25],
        [side * (24 + flap), -19 - flap],
        [side * 15, -9],
      ],
      c.second,
    );
  }
  s.ball(0, -14, 18, 21, c.main);
  s.ball(0, 5, 17, 12, c.main);
  s.ball(0, -4, 16, 10, c.main, { outline: false });
  for (const [x, y, r] of [
    [-8, -26, 3],
    [3, -29, 2],
    [9, -22, 3.4],
    [-2, -21, 1.8],
    [-12, -17, 2],
  ] as const) {
    s.ball(x, y, r, r * 0.8, c.second, { outline: false, light: 0.15 });
  }
  if (stage > 2) {
    for (const [x, y] of [
      [-10, -31],
      [0, -34],
      [10, -31],
    ] as const) {
      s.poly(
        [
          [x - 3, y + 5],
          [x * 1.25, y - 2],
          [x + 3, y + 5],
        ],
        c.trim,
      );
    }
    crack(
      s,
      [
        [13, -16],
        [8, -14],
        [11, -10],
      ],
      true,
    );
  }
  const eyes = SIDES.map((side) => eye(s, side * 8.5, -5, 6, side, stage, c.second));
  // Beak
  const gape = pose.open ? 4 : 1;
  s.ball(0, 9, 6.5, 3 + gape, [MOUTH, MOUTH, MOUTH, MOUTH, MOUTH]);
  s.poly(
    [
      [-5, 5],
      [5, 5],
      [0, 11 - gape * 0.3],
    ],
    c.trim,
  );
  s.poly(
    [
      [-4, 10 + gape],
      [4, 10 + gape],
      [0, 7 + gape],
    ],
    c.trim,
    { light: -0.3 },
  );
  return eyes;
};

const BODIES: Readonly<Record<BodyId, Draw>> = {
  clock,
  hydra,
  golem,
  blob,
  spider,
  ghost,
  robot,
  kraken,
};

export function drawBody(body: BodyId, colors: BossColors, pose: Pose) {
  const picture = new Sculpture(BOSS_SIZE);
  const eyes = BODIES[body](picture, colors, pose);
  return { picture, eyes };
}

/** A still picture of a boss, for pages and preview images. */
export function drawPortrait(body: BodyId, palette: Palette, stage: Pose['stage'] = 1): Picture {
  const { picture, eyes } = drawBody(body, bossColors(palette), { time: 0.12, stage, open: false });
  for (const { x, y, size, color } of eyes) {
    picture.block(x - size / 2, y - size / 2, size, size, [color, color, color, color, color], {
      outline: false,
    });
  }
  return picture;
}
