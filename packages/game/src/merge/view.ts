import { MERGE_LEVELS, type MergeConfig, type MergeSet } from '@bms/shared';
import { ARENA, drawArena } from '../art/arenas.ts';
import { fromHsl, toHsl } from '../art/color.ts';
import { GLYPH, GLYPHS, toPixelText } from '../art/font.ts';
import { EMPTY, INK, type Picture } from '../art/sculpture.ts';
import { DT, WORLD } from '../sim/constants.ts';
import { SIGNAL } from '../view/signal.ts';
import { BOX, HAND_Y, type MergeSim, type MergeSimEvent, RULES, radiusOf, sizeOf } from './sim.ts';
import { drawTokens, TOKEN_PIXEL } from './tokens.ts';

/** The upgrades along the top, from the first thing to the goal. */
const LADDER = { y: 98, left: 34, right: 312, radius: 15, goal: 24 } as const;
const NEXT = { x: 270, y: 38 } as const;
const WALL = 8;
const GRAVITY = 420;

interface Bit {
  x: number;
  y: number;
  vx: number;
  vy: number;
  color: string;
  size: number;
  age: number;
  life: number;
}
interface Note {
  text: string;
  x: number;
  y: number;
  color: string;
  pixel: number;
  age: number;
  life: number;
}
interface Ring {
  x: number;
  y: number;
  radius: number;
  age: number;
}

const css = (color: number) => `#${color.toString(16).padStart(6, '0')}`;

/** Draws the merge game on a plain canvas. It needs no graphics card and no game engine. */
export class MergeView {
  reducedMotion: boolean;
  private readonly config: MergeConfig;
  private readonly context: CanvasRenderingContext2D;
  private readonly tokens: HTMLCanvasElement[];
  private readonly place: HTMLCanvasElement;
  /** The same arena without the box, for wide screens. */
  private readonly around: HTMLCanvasElement;
  private readonly outside: string;
  private readonly words = new Map<string, HTMLCanvasElement>();
  private bits: Bit[] = [];
  private notes: Note[] = [];
  private rings: Ring[] = [];
  /** How far each thing has rolled. Things slowly turn upright again, so they stay easy to read. */
  private readonly turns = new Map<number, { angle: number; x: number }>();
  private shake = 0;
  private flash = 0;
  private known = 1;
  private shownScore = 0;
  private seconds = 0;

  constructor(
    canvas: HTMLCanvasElement,
    config: MergeConfig,
    set: MergeSet,
    line: number,
    reducedMotion: boolean,
  ) {
    const context = canvas.getContext('2d', { alpha: false });
    if (!context) throw new Error('This browser cannot draw the game');
    this.context = context;
    this.config = config;
    this.reducedMotion = reducedMotion;
    this.tokens = drawTokens(set, config.palette).map(toCanvas);
    this.around = this.drawArena();
    this.place = this.drawPlace(line);
    const { h, s } = toHsl(config.palette.secondary);
    this.outside = css(fromHsl(h, Math.min(s, 0.45), 0.04));
  }

  /** Forgets the last game. */
  reset(): void {
    this.bits = [];
    this.notes = [];
    this.rings = [];
    this.turns.clear();
    this.shake = 0;
    this.flash = 0;
    this.known = 1;
    this.shownScore = 0;
  }

  /** Turns what happened in one step into something to see. */
  show(event: MergeSimEvent): void {
    if (event.type === 'merge') {
      const { level, x, y, points, chain } = event;
      const radius = radiusOf(level);
      this.rings.push({ x, y, radius, age: 0 });
      this.burst(x, y, radius, level);
      const text = chain > 1 ? `+${points} x${chain}` : `+${points}`;
      this.notes.push(note(text, x, y - radius * 0.4, css(SIGNAL.text), 2.5, 0.9));
      if (level > this.known) {
        this.known = level;
        // The hand of the player covers the lower part of a phone, so news is shown above the box.
        const name = this.config.names[level - 1] ?? '';
        this.notes = this.notes.filter(({ pixel }) => pixel !== 3);
        this.notes.push(note(`${name}!`, WORLD.width / 2, 127, css(SIGNAL.player), 3, 1.5));
      }
      if (level >= 4) this.shake = Math.max(this.shake, (level - 3) * 1.6);
    }
    if (event.type === 'end') {
      this.notes = [];
      this.flash = event.outcome === 'win' ? 1 : 0.6;
      if (event.outcome === 'win') {
        for (let i = 0; i < 5; i++) this.burst(70 + i * 55, 330 + (i % 2) * 90, 60, i + 2);
        const name = this.config.names[MERGE_LEVELS - 1] ?? '';
        this.notes.push(note(`${name}!`, WORLD.width / 2, 127, css(SIGNAL.player), 3, 3));
      } else {
        const why = event.why === 'full' ? 'Too full!' : 'Time is up!';
        this.notes.push(note(why, WORLD.width / 2, 300, css(SIGNAL.danger), 4, 3));
      }
    }
  }

  /** Moves everything that is only for show by one step. */
  step(sim: MergeSim): void {
    this.seconds += DT;
    this.shake *= 0.86;
    this.flash = Math.max(0, this.flash - DT * 2.5);
    this.shownScore += Math.ceil((sim.score - this.shownScore) * 0.18);
    for (const bit of this.bits) {
      bit.age += DT;
      bit.vy += GRAVITY * DT;
      bit.x += bit.vx * DT;
      bit.y += bit.vy * DT;
    }
    for (const item of [...this.notes, ...this.rings]) item.age += DT;
    this.bits = this.bits.filter(({ age, life }) => age < life);
    this.notes = this.notes.filter(({ age, life }) => age < life);
    this.rings = this.rings.filter(({ age }) => age < 0.3);
    const alive = new Set<number>();
    for (const { id, x, level } of sim.things) {
      alive.add(id);
      const turn = this.turns.get(id) ?? { angle: 0, x };
      turn.angle = (turn.angle + (x - turn.x) / radiusOf(level)) * 0.985;
      turn.x = x;
      this.turns.set(id, turn);
    }
    for (const id of this.turns.keys()) if (!alive.has(id)) this.turns.delete(id);
  }

  draw(sim: MergeSim, playing: boolean): void {
    const { context: c } = this;
    const { width, height } = c.canvas;
    const zoom = Math.min(width / WORLD.width, height / WORLD.height);
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.fillStyle = this.outside;
    c.fillRect(0, 0, width, height);
    const shake = this.reducedMotion ? 0 : this.shake;
    const jolt = () => (shake > 0.2 ? (Math.random() * 2 - 1) * shake : 0);
    c.setTransform(
      zoom,
      0,
      0,
      zoom,
      (width - WORLD.width * zoom) / 2 + jolt() * zoom,
      (height - WORLD.height * zoom) / 2 + jolt() * zoom,
    );
    c.imageSmoothingEnabled = false;
    const top = -ARENA.spare * 2;
    const sides = Math.ceil((width / zoom / WORLD.width - 1) / 2);
    for (let i = 1; i <= sides; i++) {
      for (const side of [-i, i]) this.drawAround(side, top);
    }
    c.drawImage(this.place, 0, top, WORLD.width, this.place.height * 2);

    this.drawLine(sim);
    if (playing) {
      this.drawHand(sim);
      if (sim.drops === 0) this.drawHelp();
    }
    for (const thing of sim.things) {
      const angle = this.turns.get(thing.id)?.angle ?? 0;
      // A new thing jumps a little over its size.
      const pop = this.reducedMotion
        ? 0
        : Math.max(0, 1 - Math.abs(thing.age - 0.16) / 0.12) * 0.08;
      const grown = thing.level > 1 && thing.age < 0.3 && !thing.landed ? pop : 0;
      this.drawToken(thing.level, thing.x, thing.y, sizeOf(thing) * (1 + grown), angle);
      if (thing.over > RULES.calm) this.drawAlarm(thing.x, thing.y, sizeOf(thing));
    }
    this.drawEffects();
    this.drawHud(sim);
    if (this.flash > 0 && !this.reducedMotion) {
      c.globalAlpha = this.flash * 0.35;
      c.fillStyle = css(sim.outcome === 'win' ? SIGNAL.warning : SIGNAL.danger);
      c.fillRect(-WORLD.width * 4, -WORLD.height, WORLD.width * 9, WORLD.height * 3);
      c.globalAlpha = 1;
    }
  }

  /** One more arena beside the game. Every second one is mirrored, so that no edge can be seen. */
  private drawAround(side: number, top: number): void {
    const { context: c } = this;
    c.save();
    c.translate(side * WORLD.width, 0);
    if (side % 2 !== 0) {
      c.translate(WORLD.width, 0);
      c.scale(-1, 1);
    }
    c.drawImage(this.around, 0, top, WORLD.width, this.around.height * 2);
    c.restore();
  }

  private drawToken(level: number, x: number, y: number, radius: number, angle = 0): void {
    const token = this.tokens[level - 1];
    if (!token) return;
    const { context: c } = this;
    // The picture has a border of one pixel around the circle.
    const half = radius * (token.width / 2 / (radiusOf(level) / TOKEN_PIXEL));
    if (Math.abs(angle) < 0.02) {
      c.drawImage(token, x - half, y - half, half * 2, half * 2);
      return;
    }
    c.save();
    c.translate(x, y);
    c.rotate(angle);
    c.drawImage(token, -half, -half, half * 2, half * 2);
    c.restore();
  }

  private drawLine(sim: MergeSim): void {
    const { context: c } = this;
    const { danger } = sim;
    const blink = danger > 0 && (this.reducedMotion || this.seconds % 0.5 < 0.3);
    if (blink) {
      c.globalAlpha = 0.12 + danger * 0.25;
      c.fillStyle = css(SIGNAL.danger);
      c.fillRect(BOX.left, sim.line - 60, BOX.right - BOX.left, 60);
      c.globalAlpha = 1;
    }
    c.fillStyle = css(blink ? SIGNAL.danger : SIGNAL.warning);
    c.globalAlpha = blink ? 1 : 0.55;
    for (let x = BOX.left; x < BOX.right; x += 14) c.fillRect(x, sim.line - 1, 8, 2);
    c.globalAlpha = 1;
  }

  private drawHand(sim: MergeSim): void {
    const { context: c } = this;
    const { hand, handX: x } = sim;
    const radius = radiusOf(hand);
    // Where it would land, so that aiming needs no guessing.
    let landing: number = BOX.floor - radius;
    for (const thing of sim.things) {
      const reach = radius + sizeOf(thing);
      const dx = thing.x - x;
      if (Math.abs(dx) < reach)
        landing = Math.min(landing, thing.y - Math.sqrt(reach ** 2 - dx ** 2));
    }
    c.fillStyle = css(SIGNAL.text);
    c.globalAlpha = 0.4;
    for (let y = HAND_Y + radius + 6; y < landing + radius - 6; y += 12) c.fillRect(x - 1, y, 2, 6);
    c.globalAlpha = sim.wait > 0 ? 0.45 : 1;
    // Comes back into the hand after a drop.
    const grown = 1 - (sim.wait / RULES.dropWait) * 0.5;
    this.drawToken(hand, x, HAND_Y, radius * grown);
    c.globalAlpha = 1;
  }

  /** Marks what is too high, so that a loss explains itself. */
  private drawAlarm(x: number, y: number, radius: number): void {
    const { context: c } = this;
    c.strokeStyle = css(SIGNAL.danger);
    c.lineWidth = 4;
    c.beginPath();
    c.arc(x, y, radius + 1, 0, Math.PI * 2);
    c.stroke();
  }

  private drawHelp(): void {
    const touch = matchMedia('(pointer: coarse)').matches;
    const lines = touch ? ['Slide to aim', 'Let go to drop'] : ['Move to aim', 'Click to drop'];
    lines.forEach((text, i) => {
      this.write(text, WORLD.width / 2, 400 + i * 30, 2.5, css(SIGNAL.text), 0.5);
    });
  }

  private drawEffects(): void {
    const { context: c } = this;
    for (const { x, y, color, size, age, life } of this.bits) {
      c.globalAlpha = Math.min(1, (1 - age / life) * 2);
      c.fillStyle = color;
      c.fillRect(x - size / 2, y - size / 2, size, size);
    }
    for (const { x, y, radius, age } of this.rings) {
      const share = age / 0.3;
      c.globalAlpha = 1 - share;
      c.strokeStyle = css(SIGNAL.text);
      c.lineWidth = 4 * (1 - share) + 1;
      c.beginPath();
      c.arc(x, y, radius * (0.8 + share * 0.6), 0, Math.PI * 2);
      c.stroke();
    }
    for (const { text, x, y, color, pixel, age, life } of this.notes) {
      c.globalAlpha = Math.min(1, (1 - age / life) * 3);
      const rise = pixel === 3 || this.reducedMotion ? 0 : (age / life) * 26;
      this.write(text, x, y - rise, pixel, color, 0.5);
    }
    c.globalAlpha = 1;
  }

  private drawHud(sim: MergeSim): void {
    const { context: c } = this;
    const text = css(SIGNAL.text);
    this.write('SCORE', 20, 16, 1.5, css(SIGNAL.warning), 0);
    this.write(this.shownScore.toLocaleString('en-US'), 20, 34, 3, text, 0);
    this.write('NEXT', 204, 31, 1.5, css(SIGNAL.warning), 0);
    this.drawToken(sim.next, NEXT.x, NEXT.y, radiusOf(sim.next) * 0.62);
    const left = Math.ceil(RULES.limit - sim.seconds);
    if (left <= 30) this.write(`${left}`, 160, 31, 3, css(SIGNAL.danger), 0.5);

    const { y, left: from, right: to, radius, goal } = LADDER;
    c.fillStyle = css(INK);
    c.globalAlpha = 0.5;
    c.fillRect(from - 22, y - 20, to - from + 56, 40);
    c.globalAlpha = 1;
    for (let level = 1; level <= MERGE_LEVELS; level++) {
      const last = level === MERGE_LEVELS;
      const x = from + ((to - from) * (level - 1)) / (MERGE_LEVELS - 1) + (last ? 4 : 0);
      if (!last) {
        c.fillStyle = text;
        c.globalAlpha = 0.5;
        c.fillRect(x + radius + 4, y - 1, 9, 2);
      }
      // What was not made yet is dim. The goal is always bright.
      c.globalAlpha = last || level <= sim.bestLevel ? 1 : 0.4;
      this.drawToken(level, x, y, last ? goal : radius);
      c.globalAlpha = 1;
    }
  }

  private burst(x: number, y: number, radius: number, level: number): void {
    if (this.reducedMotion) return;
    const colors = [SIGNAL.text, SIGNAL.warning, SIGNAL.player].map(css);
    for (let i = 0; i < 6 + level * 3; i++) {
      const angle = Math.random() * Math.PI * 2;
      const speed = 60 + Math.random() * 150;
      this.bits.push({
        x: x + Math.cos(angle) * radius * 0.7,
        y: y + Math.sin(angle) * radius * 0.7,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - 60,
        color: colors[i % colors.length] ?? '#fff',
        size: 3 + Math.random() * 3,
        age: 0,
        life: 0.35 + Math.random() * 0.35,
      });
    }
  }

  /** Our own pixel letters. Languages that they cannot write use the font of the system. */
  private write(
    text: string,
    x: number,
    y: number,
    pixel: number,
    color: string,
    origin: 0 | 0.5,
  ): void {
    const { context: c } = this;
    const letters = toPixelText(text);
    const most = WORLD.width - 24;
    if (letters === null) {
      c.font = `bold ${GLYPH.height * pixel}px ui-monospace, Menlo, Consolas, monospace`;
      c.textBaseline = 'top';
      const width = Math.min(most, c.measureText(text).width);
      c.lineWidth = 4;
      c.strokeStyle = css(INK);
      c.fillStyle = color;
      c.strokeText(text, x - width * origin, y, most);
      c.fillText(text, x - width * origin, y, most);
      return;
    }
    const key = `${color}${letters}`;
    let word = this.words.get(key);
    if (!word) {
      // Points and scores change all the time, so old ones must go.
      if (this.words.size > 200) this.words.clear();
      word = drawWord(letters, color);
      this.words.set(key, word);
    }
    const size = Math.min(pixel, most / word.width);
    c.drawImage(word, x - word.width * size * origin, y, word.width * size, word.height * size);
  }

  /** The arena of the brand, dark enough that the things stand out. */
  private drawArena(): HTMLCanvasElement {
    const { arena, palette } = this.config;
    const canvas = toCanvas(drawArena(arena, palette).picture);
    const c = canvas.getContext('2d');
    if (c) {
      c.fillStyle = 'rgb(8 7 14 / 55%)';
      c.fillRect(0, 0, canvas.width, canvas.height);
    }
    return canvas;
  }

  /** The arena with the box in it. Drawn once. */
  private drawPlace(line: number): HTMLCanvasElement {
    const { palette } = this.config;
    const place = this.drawArena();
    const c = place.getContext('2d');
    if (!c) return place;
    // Two world units are one pixel here, as in the fight.
    const at = (value: number) => Math.round(value / 2);
    const top = ARENA.spare;
    const [left, right] = [at(BOX.left), at(BOX.right)];
    const [ceiling, floor] = [top + at(line) - 24, top + at(BOX.floor)];
    const wall = WALL / 2;
    c.fillStyle = 'rgb(8 7 14 / 62%)';
    c.fillRect(left, ceiling, right - left, floor - ceiling);
    const { h, s } = toHsl(palette.primary);
    const shade = (light: number) => css(fromHsl(h, Math.min(s, 0.75), light));
    const plank = (x: number, y: number, w: number, high: number) => {
      c.fillStyle = css(INK);
      c.fillRect(x - 1, y - 1, w + 2, high + 2);
      c.fillStyle = shade(0.45);
      c.fillRect(x, y, w, high);
      c.fillStyle = shade(0.66);
      c.fillRect(x, y, w, 1);
      c.fillRect(x, y, 1, high);
      c.fillStyle = shade(0.27);
      c.fillRect(x, y + high - 1, w, 1);
      c.fillRect(x + w - 1, y, 1, high);
    };
    plank(left - wall, ceiling, wall, floor - ceiling + 6);
    plank(right, ceiling, wall, floor - ceiling + 6);
    plank(left - wall - 3, floor, right - left + wall * 2 + 6, 6);
    return place;
  }
}

const note = (
  text: string,
  x: number,
  y: number,
  color: string,
  pixel: number,
  life: number,
): Note => ({ text, x, y, color, pixel, life, age: 0 });

function toCanvas({ width, height, pixels }: Picture): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext('2d');
  if (!context) throw new Error('This browser cannot draw the game');
  const image = context.createImageData(width, height);
  pixels.forEach((color, i) => {
    if (color !== EMPTY) image.data.set([color >> 16, (color >> 8) & 255, color & 255, 255], i * 4);
  });
  context.putImageData(image, 0, 0);
  return canvas;
}

/** Letters with an ink line around them. */
function drawWord(letters: string, color: string): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = letters.length * GLYPH.advance + 1;
  canvas.height = GLYPH.height + 2;
  const context = canvas.getContext('2d');
  if (!context) return canvas;
  for (const [grow, fill] of [
    [1, css(INK)],
    [0, color],
  ] as const) {
    context.fillStyle = fill;
    [...letters].forEach((letter, i) => {
      GLYPHS.get(letter)?.forEach((row, y) => {
        [...row].forEach((dot, x) => {
          const size = 1 + grow * 2;
          if (dot === '#') {
            context.fillRect(1 + i * GLYPH.advance + x - grow, 1 + y - grow, size, size);
          }
        });
      });
    });
  }
  return canvas;
}
