import type { PropId } from '@bms/shared';
import { EMPTY, INK, type Picture } from './sculpture.ts';

/**
 * What the boss throws, 13 by 13. Always red with a light middle, because red means danger in
 * every arena. r is red, d dark red, w light and k ink. The ink line around it is added below.
 */
const PROPS: Readonly<Record<PropId, readonly string[]>> = {
  orb: [
    '....rrrrr....',
    '..rrrrrrrrr..',
    '.rrrrrrrrrrr.',
    '.rrrwwwwwrrd.',
    'rrrwwwwwwwrrd',
    'rrrwwwwwwwrrd',
    'rrrwwwwwwwrrd',
    'rrrwwwwwwwrdd',
    'rrrwwwwwwwrdd',
    '.rrrwwwwwrdd.',
    '.rrrrrrrrddd.',
    '..rrrrddddd..',
    '....ddddd....',
  ],
  paper: [
    '..rrrrrrrr...',
    '..rwwwwwwrr..',
    '..rwwwwwwrrr.',
    '..rwddddwwwr.',
    '..rwwwwwwwwr.',
    '..rwdddddwwr.',
    '..rwwwwwwwwr.',
    '..rwdddddwwr.',
    '..rwwwwwwwwr.',
    '..rwdddwwwwr.',
    '..rwwwwwwwwr.',
    '..rrrrrrrrrr.',
    '...dddddddd..',
  ],
  envelope: [
    '.............',
    '.rrrrrrrrrrr.',
    'rrwwwwwwwwwrr',
    'rwrwwwwwwwrwr',
    'rwwrwwwwwrwwr',
    'rwwwrwwwrwwwr',
    'rwwwwrrrwwwwr',
    'rwwwrwwwrwwwr',
    'rwwrwwwwwrwwr',
    'rwrwwwwwwwrwr',
    'rrwwwwwwwwwrr',
    '.rrrrrrrrrrr.',
    '..ddddddddd..',
  ],
  coin: [
    '....rrrrr....',
    '..rrwwwwwrr..',
    '.rwwwwwwwwwr.',
    '.rwwwrrrwwwr.',
    'rwwwrwwwrwwwr',
    'rwwwrwwwwwwwr',
    'rwwwwrrrwwwwr',
    'rwwwwwwwrwwwr',
    'rwwwrwwwrwwwd',
    '.rwwwrrrwwwd.',
    '.rwwwwwwwwwd.',
    '..rrwwwwwdd..',
    '....ddddd....',
  ],
  bug: [
    '..r.......r..',
    '...r..r..r...',
    '....rrrrr....',
    'r..rwrrrwr..r',
    '.r.rrrrrrr.r.',
    '..rwwwrwwwr..',
    '.rrwwwrwwwrr.',
    'r.rwwwrwwwr.r',
    '..rwrwrwrwr..',
    '.rrwwwrwwwrr.',
    'r..rwwrwwr..r',
    '....rrrrr....',
    '.............',
  ],
  gear: [
    '.....rrr.....',
    '..rr.rrr.rr..',
    '.rrrrrrrrrrr.',
    '.rrrwwwwwrrr.',
    '..rwwwwwwwr..',
    'rrrwwrrrwwrrr',
    'rrrwwrkrwwrrd',
    'rrrwwrrrwwrdd',
    '..rwwwwwwwd..',
    '.rrrwwwwwrdd.',
    '.rrrrrrrdddd.',
    '..rr.rdd.dd..',
    '.....ddd.....',
  ],
  clock: [
    '.rr.......rr.',
    'rrr.rrrrr.rrr',
    'r.rrwwwwwrr.r',
    '.rrwwwrwwwrr.',
    '.rwwwwrwwwwr.',
    'rrwwwwrwwwwrr',
    'rrwwwwrrrwwrr',
    'rrwwwwwwwwwrr',
    '.rwwwwwwwwwr.',
    '.rrwwwwwwwrr.',
    '..rrwwwwwrr..',
    '.rr.rrrrr.rr.',
    '.dd.......dd.',
  ],
  cloud: [
    '.............',
    '.....rrrr....',
    '....rwwwwr...',
    '..rrwwwwwwrr.',
    '.rwwwwwwwwwwr',
    'rwwwwwwwwwwwr',
    'rwwwwwwwwwwwr',
    'rwwwwwwwwwwwr',
    '.rrrrrrrrrrr.',
    '..d..dd..d...',
    '...d..dd..d..',
    '..dd..d..dd..',
    '.............',
  ],
  chat: [
    '..rrrrrrrrr..',
    '.rwwwwwwwwwr.',
    'rwwwwwwwwwwwr',
    'rwwwwwwwwwwwr',
    'rwrrwrrwrrwwr',
    'rwrrwrrwrrwwr',
    'rwwwwwwwwwwwr',
    'rwwwwwwwwwwwr',
    '.rwwwwwwwwwr.',
    '..rwwwrrrrr..',
    '..rwwr.......',
    '..rwr........',
    '..rr.........',
  ],
  lock: [
    '....rrrrr....',
    '...rrdddrr...',
    '..rrd...drr..',
    '..rr.....rr..',
    '..rr.....rr..',
    '.rrrrrrrrrrr.',
    '.rwwwwwwwwwr.',
    '.rwwwrrrwwwr.',
    '.rwwwrrrwwwr.',
    '.rwwwwrwwwwr.',
    '.rwwwwrwwwwr.',
    '.rwwwwwwwwwr.',
    '.ddddddddddd.',
  ],
  box: [
    '......r......',
    '....rrwrr....',
    '..rrwwwwwrr..',
    'rrwwwwwwwwwrr',
    'rrrwwwwwwwrrr',
    'rwrrrwwwrrrdr',
    'rwwwrrrrrdddr',
    'rwwwwwrdddddr',
    'rwwwwwrdddddr',
    'rwwwwwrdddddr',
    '.rrwwwrdddrr.',
    '...rrwrdrr...',
    '.....rrr.....',
  ],
  chart: [
    'rrrrrrrrrrrrr',
    'rwwwwwwwwwwwr',
    'rwwwwwwwwrrwr',
    'rwwwwwwwwrrwr',
    'rwwwwwrrwrrwr',
    'rwwwwwrrwrrwr',
    'rwwwwwrrwrrwr',
    'rwrrwwrrwrrwr',
    'rwrrwwrrwrrwr',
    'rwrrwwrrwrrwr',
    'rwwwwwwwwwwwr',
    'rrrrrrrrrrrrr',
    '.ddddddddddd.',
  ],
};

/** These can be shot down, so they look different: a dart that points where it flies. */
const DART = [
  '.............',
  'rr...........',
  '.rrr.........',
  '.rrrrrr......',
  '..rwwrrrrr...',
  '..rwwwwwrrrr.',
  '.rrwwwwwwwrrr',
  '..rwwwwwrrrd.',
  '..rwwrrrrd...',
  '.rrrrrrd.....',
  '.rrdd........',
  'dd...........',
  '.............',
];

/** The player's ship, seen from above: straight ahead. The free middle shows the part to protect. */
const SHIP = [
  '.......g.......',
  '......ggg......',
  '......gwg......',
  '.....ggwgg.....',
  '.....gwwgg.....',
  '....ggkkkgg....',
  '....gkkkkkg....',
  '.w..gkkkkkg..w.',
  '.g.ggkkkkkgg.g.',
  '.ggggkkkkkgggg.',
  '.gggggkkkggggd.',
  '.ggdggggdgdggd.',
  '.gd.dgggdd.ddd.',
  '.d...tdt....d..',
  '.....t.t.......',
];

const COLORS: Readonly<Record<string, number>> = {
  r: 0xff4d5e,
  d: 0xb3263f,
  w: 0xfff3e2,
  k: INK,
};
const SHIP_COLORS: Readonly<Record<string, number>> = {
  g: 0x74f2c6,
  d: 0x2f9d80,
  t: 0x8fa3ad,
  w: 0xeafff7,
  k: 0x0b1512,
};

/** Turns rows of letters into a picture with an ink line around it. */
function outlined(rows: readonly string[], colors: Readonly<Record<string, number>>): Picture {
  const width = (rows[0]?.length ?? 0) + 2;
  const height = rows.length + 2;
  const at = (x: number, y: number) => colors[rows[y - 1]?.[x - 1] ?? ''];
  const pixels = new Int32Array(width * height);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const near = at(x - 1, y) ?? at(x + 1, y) ?? at(x, y - 1) ?? at(x, y + 1);
      pixels[y * width + x] = at(x, y) ?? (near === undefined ? EMPTY : INK);
    }
  }
  return { width, height, pixels };
}

export const drawProp = (id: PropId): Picture => outlined(PROPS[id], COLORS);
export const drawDart = (): Picture => outlined(DART, COLORS);
export const drawShip = (): Picture => outlined(SHIP, SHIP_COLORS);
