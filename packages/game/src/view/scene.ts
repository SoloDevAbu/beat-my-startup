import type { AttackId, BossConfig, PlayStats } from '@bms/shared';
import type { GameEvent } from '@bms/shared/game';
import * as Phaser from 'phaser';
import { ARENA, drawArena, type Light } from '../art/arenas.ts';
import { BOSS_SIZE } from '../art/bosses.ts';
import { drawDart, drawProp, drawShip } from '../art/props.ts';
import { BOSS, DT, PLAYER, TIMING, WORLD } from '../sim/constants.ts';
import { createFight, fightSeconds, fightStats, stepFight } from '../sim/fight.ts';
import type { Fight, FightInput, SimEvent } from '../sim/types.ts';
import type { Sound } from '../sound/sound.ts';
import { makeTheme, SIGNAL, type Theme } from './colors.ts';
import type { Controls } from './controls.ts';
import { drawBars, drawFrame, drawLights, drawPupils, drawShipParts, drawZones } from './draw.ts';
import { Label, makePixelFont } from './label.ts';
import { addPicture, BossFrames, PIXEL } from './textures.ts';

type Image = Phaser.GameObjects.Image;
type Pen = Phaser.GameObjects.Graphics;

export interface SceneOptions {
  config: BossConfig;
  sound: Pick<Sound, 'play' | 'setStage' | 'stopMusic' | 'update'>;
  onEvent: (event: GameEvent) => void;
  reducedMotion: boolean;
  /** Replaces the person's input. Used by recordings and tests. */
  driver?: ((fight: Fight) => FightInput) | undefined;
  /** When true, time moves only through `advance`. */
  manualClock?: boolean | undefined;
}

/** Seconds between the last hit and the `ended` event, so the ending can be seen. */
const ENDING = { win: 1.1, lose: 0.9 };
/** A part of a beaten boss that flies away. */
interface Piece {
  image: Image;
  x: number;
  y: number;
  vx: number;
  vy: number;
  spin: number;
}

const SMOKE = 0x8d7f86;
const NO_INPUT: FightInput = { moveX: 0, moveY: 0, dash: false };
/** Drawing order, back to front. Dangers and the ship are never covered by text or effects. */
const DEPTH = {
  line: 0,
  zones: 1,
  boss: 2,
  shots: 3,
  sparks: 4,
  bullets: 5,
  ship: 6,
  hud: 7,
  frame: 8,
};

export class FightScene extends Phaser.Scene {
  controls: Controls | null = null;
  reducedMotion: boolean;
  private readonly options: SceneOptions;
  private readonly theme: Theme;
  private fight: Fight;
  private running = false;
  private paused = false;
  /** Seconds left of the ending, after the fight is decided. */
  private ending = 0;
  /** Seconds that everything stands still for after a hit. */
  private freeze = 0;
  /** Time that has passed but has not been stepped yet. */
  private clock = 0;
  private seconds = 0;
  private bossFlash = 0;
  private shownHp = 0;
  private lineTime = 0;
  private bannerTime = 0;
  private taunts = 0;
  private attacks = 0;
  private drawn = 0;
  private shipX = 180;
  private shipLean = 0;
  private fights = 0;
  private lastHitBy: AttackId | null = null;

  /** Drawn at the size of the art pixels, so that warnings have the same look as the rest. */
  private zones!: Phaser.Textures.DynamicTexture;
  private zonePen!: Pen;
  private zoneLayer!: Image;
  private arena!: Image;
  private lamps: Light[] = [];
  private lightPen!: Pen;
  private bossFrames!: BossFrames;
  private boss!: Image;
  /** The same picture in one color: around the boss in the last stand, or over it after a hit. */
  private aura!: Image;
  private glow!: Image;
  private pupils!: Pen;
  private ship!: Image;
  private shipPen!: Pen;
  private readonly pieces: Piece[] = [];
  private bars!: Pen;
  private hurtFlash!: Phaser.GameObjects.Rectangle;
  private nameText!: Label;
  private lineText!: Label;
  private banner!: Label;
  private hint!: Label;
  private timer!: Label;
  private sparks!: Phaser.GameObjects.Particles.ParticleEmitter;
  private readonly shots: Image[] = [];
  private readonly bullets: Image[] = [];

  constructor(options: SceneOptions) {
    super('fight');
    this.options = options;
    this.reducedMotion = options.reducedMotion;
    this.theme = makeTheme(options.config.palette);
    this.fight = createFight(options.config, 0);
    this.shownHp = this.fight.boss.maxHp;
  }

  create(): void {
    this.makeTextures();
    const { theme } = this;
    const { config } = this.options;
    const pen = (depth: number) => this.add.graphics().setDepth(depth);
    this.arena = this.add
      .image(0, -ARENA.spare * PIXEL, 'arena')
      .setOrigin(0)
      .setScale(PIXEL)
      .setDepth(-2);
    this.lightPen = pen(-1);
    this.zonePen = this.make.graphics({}, false).setScale(1 / PIXEL);
    this.zoneLayer = this.add
      .image(0, 0, 'zones')
      .setOrigin(0)
      .setScale(PIXEL)
      .setDepth(DEPTH.zones);
    this.bossFrames = new BossFrames(this.textures, config.body, theme.colors);
    const { key } = this.bossFrames.get(1, false, 0);
    const picture = () => this.add.image(0, 0, key).setScale(PIXEL).setDepth(DEPTH.boss);
    const { FILL } = Phaser.TintModes;
    this.aura = picture().setTint(SIGNAL.danger).setTintMode(FILL);
    this.boss = picture();
    this.pupils = pen(DEPTH.boss);
    this.glow = picture().setTint(SIGNAL.dangerCore).setTintMode(FILL).setAlpha(0.18);
    this.shipPen = pen(DEPTH.ship);
    this.ship = this.add.image(0, 0, 'ship').setScale(PIXEL).setDepth(DEPTH.ship);
    this.shipPen.setDepth(DEPTH.ship + 0.1);
    this.bars = pen(DEPTH.hud);
    drawFrame(pen(DEPTH.frame), theme);
    this.sparks = this.add
      .particles(0, 0, 'spark', {
        speed: { min: 60, max: 260 },
        lifespan: { min: 180, max: 480 },
        scale: { start: 1, end: 0.35 },
        emitting: false,
      })
      .setDepth(DEPTH.sparks);
    this.hurtFlash = this.add
      .rectangle(0, 0, WORLD.width, WORLD.height, SIGNAL.danger)
      .setOrigin(0)
      .setAlpha(0)
      .setDepth(DEPTH.line);
    const x = WORLD.width / 2;
    const text = (y: number, pixel: number, color: number) =>
      new Label(this, { x, y, pixel, color, depth: DEPTH.line });
    this.lineText = text(200, 1.5, SIGNAL.text);
    this.hint = text(568, 1.5, SIGNAL.player);
    this.banner = text(192, 2, SIGNAL.warning);
    const hud = { pixel: 2, depth: DEPTH.hud };
    this.nameText = new Label(this, {
      ...hud,
      x: 10,
      y: 8,
      color: SIGNAL.text,
      width: 300,
      oneLine: true,
      originX: 0,
    });
    this.nameText.setText(config.bossName).setVisible(true);
    this.timer = new Label(this, {
      ...hud,
      x: 310,
      y: 52,
      color: SIGNAL.warning,
      originX: 1,
    });
    this.scale.on('resize', this.fit, this);
    this.fit();
    this.draw(0);
  }

  begin(seed: number): void {
    this.fight = createFight(this.options.config, seed);
    this.running = true;
    this.paused = false;
    this.ending = 0;
    this.freeze = 0;
    this.clock = 0;
    this.seconds = 0;
    this.bossFlash = 0;
    this.shownHp = this.fight.boss.maxHp;
    this.bannerTime = 0;
    this.taunts = 0;
    this.attacks = 0;
    this.fights++;
    this.sparks.killAll();
    for (const piece of this.pieces.splice(0)) piece.image.destroy();
    this.tweens.killAll();
    this.hurtFlash.setAlpha(0);
    this.cameras.main.resetFX();
    this.controls?.setEnabled(true);
    this.say(this.options.config.introLine, 2.6);
    this.options.onEvent({ type: 'started', seed });
  }

  /** Drawing goes on during a pause, so that the canvas survives a resize. */
  setPaused(paused: boolean): void {
    this.paused = paused;
    this.controls?.setEnabled(this.running && !paused);
  }

  override update(_time: number, delta: number): void {
    try {
      this.play(delta);
    } catch (error) {
      this.running = false;
      this.controls?.setEnabled(false);
      this.options.sound.stopMusic();
      this.options.onEvent({
        type: 'failed',
        message: error instanceof Error ? error.message : 'Unknown error',
      });
    }
  }

  private play(delta: number): void {
    if (this.running && !this.paused) this.options.sound.update();
    if (this.running && !this.paused && !this.options.manualClock) {
      // After a long gap, continue from here instead of rushing to catch up.
      this.clock += Math.min(delta / 1_000, 0.1);
      while (this.running && this.clock >= DT) {
        this.clock -= DT;
        this.tick();
      }
    }
    this.draw(this.running ? this.clock : 0);
  }

  /** Runs this many steps at once. Only for a manual clock. */
  advance(count: number): void {
    for (let i = 0; i < count && this.running; i++) this.tick();
  }

  private tick(): void {
    if (this.freeze > 0) {
      this.freeze -= DT;
      return;
    }
    this.seconds += DT;
    this.bossFlash -= DT;
    this.lineTime -= DT;
    this.bannerTime -= DT;
    this.shownHp = Math.max(this.fight.boss.hp, this.shownHp - 40 * DT);
    if (this.ending > 0) {
      this.ending -= DT;
      if (this.ending <= 0) this.finish(fightStats(this.fight));
      return;
    }
    const { driver } = this.options;
    const input = driver ? driver(this.fight) : (this.controls?.read(this.fight) ?? NO_INPUT);
    stepFight(this.fight, input);
    for (const event of this.fight.events) this.react(event);
  }

  private finish(stats: PlayStats): void {
    this.running = false;
    this.controls?.setEnabled(false);
    this.options.onEvent({ type: 'ended', stats });
  }

  private react(event: SimEvent): void {
    const { config } = this.options;
    const { boss, player } = this.fight;
    this.playSound(event);
    switch (event.type) {
      case 'attack':
        this.announce(event.label.toUpperCase(), 1.1);
        // The first warning gets the player's full attention.
        if (this.attacks === 0) this.lineTime = 0;
        if (++this.attacks % 4 === 3) this.taunt();
        break;
      case 'boss-hit':
        this.bossFlash = 0.15;
        this.burst(event.x, event.y, 2, this.theme.bossTrim);
        break;
      case 'shot-down':
        this.burst(event.x, event.y, 8, SIGNAL.dangerCore);
        break;
      case 'blast':
        this.shake(0.004, 120);
        // Smoke, because red bits would look like more danger.
        this.burst(event.x, event.y, 8, SMOKE);
        break;
      case 'slam':
        this.shake(0.014, 220);
        this.burst(event.x, event.y + 30, 18, this.theme.boss);
        break;
      case 'dash':
        this.burst(event.x, event.y, 6, SIGNAL.player);
        break;
      case 'counter':
        this.stop(0.07);
        this.burst(event.x, event.y, 16, SIGNAL.dangerCore);
        this.announce('COUNTER! TRIPLE FIRE', 0.9);
        break;
      case 'last-stand':
        this.shake(0.01, 300);
        this.announce('LAST STAND!', 1.2);
        break;
      case 'player-hit':
        this.lastHitBy = event.by;
        this.stop(0.12);
        this.shake(0.018, 260);
        this.burst(event.x, event.y, 20, SIGNAL.player);
        if (!this.reducedMotion) {
          this.hurtFlash.setAlpha(0.4);
          this.tweens.add({ targets: this.hurtFlash, alpha: 0, duration: 260 });
        }
        break;
      case 'stage':
        this.stop(0.12);
        this.shake(0.012, 400);
        this.burst(boss.x, boss.y, 30, this.theme.boss);
        this.bannerTime = 0;
        if (event.stage === 3) this.say(config.enrageLine, 3);
        else this.taunt();
        this.options.onEvent({ type: 'stage', stage: event.stage });
        break;
      case 'over':
        this.ending = ENDING[event.outcome];
        this.bannerTime = 0;
        this.shake(0.02, 500);
        if (event.outcome === 'win') {
          this.shatter();
          this.burst(boss.x, boss.y, 70, this.theme.bossTrim);
          this.say(config.defeatLine, 5);
        } else {
          this.burst(player.x, player.y, 40, SIGNAL.player);
          this.say(config.victoryLine, 5);
          this.explainLoss();
        }
        break;
    }
  }

  private playSound(event: SimEvent): void {
    const { sound } = this.options;
    if (event.type === 'over') sound.stopMusic();
    if (event.type === 'stage') sound.setStage(event.stage);
    sound.play(event.type === 'over' ? event.outcome : event.type);
  }

  /** Losing feels fair when you know what got you and how close you were. */
  private explainLoss(): void {
    const { boss } = this.fight;
    const attack = this.options.config.attacks.find((a) => a.id === this.lastHitBy);
    const reason = this.fight.player.hp > 0 ? 'OUT OF TIME' : `HIT BY ${attack?.label ?? ''}`;
    const left = Math.max(1, Math.round((boss.hp / boss.maxHp) * 100));
    this.announce(`${reason.toUpperCase()}\nBOSS HAD ${left}% LEFT`, 5);
  }

  private taunt(): void {
    const { taunts } = this.options.config;
    this.say(taunts[this.taunts++ % taunts.length] ?? '', 2.6);
  }

  private say(text: string, seconds: number): void {
    this.lineText.setText(text);
    this.lineTime = seconds;
  }

  private announce(text: string, seconds: number): void {
    this.banner.setText(text);
    this.bannerTime = seconds;
  }

  private burst(x: number, y: number, count: number, color: number): void {
    this.sparks.setParticleTint(color);
    this.sparks.emitParticleAt(x, y, this.reducedMotion ? Math.ceil(count / 3) : count);
  }

  private shake(strength: number, ms: number): void {
    if (!this.reducedMotion) this.cameras.main.shake(ms, strength, true);
  }

  private stop(seconds: number): void {
    if (!this.reducedMotion) this.freeze = seconds;
  }

  /** `ahead` is the time since the last step. It keeps motion smooth on fast screens. */
  private draw(ahead: number): void {
    const { fight, theme } = this;
    const moving = this.freeze > 0 || this.ending > 0 ? 0 : ahead;
    const still = this.reducedMotion;
    // This layer covers the whole screen, which costs a weak device a lot.
    this.zoneLayer.setVisible(fight.zones.length > 0);
    if (fight.zones.length > 0) {
      this.zones.clear();
      drawZones(this.zonePen, fight);
      this.zones.draw(this.zonePen).render();
    }
    drawLights(this.lightPen, this.lamps, still ? 0 : this.seconds + 0.01);
    this.drawBoss();
    this.drawShip(moving);
    drawBars(this.bars, fight, theme, this.shownHp);
    this.place(this.shots, 'shot', DEPTH.shots, fight.shots, (image, s) => {
      image.setPosition(s.x, s.y - PLAYER.shotSpeed * moving);
    });
    this.place(this.bullets, 'prop', DEPTH.bullets, fight.bullets, (image, b) => {
      const dart = b.kind === 'homing';
      image.setTexture(dart ? 'dart' : 'prop');
      image.setRotation(dart ? Math.atan2(b.vy, b.vx) : this.tumble(b.id));
      image.setPosition(b.x + b.vx * moving, b.y + b.vy * moving);
      image.setDisplaySize(b.radius * 2.5, b.radius * 2.5);
      // Behind the health bar nothing can be hit, so bullets fade out before they get there.
      image.setAlpha(Math.min(1, Math.max(0, (b.y - 76) / 24)));
    });
    this.banner.setVisible(this.bannerTime > 0);
    this.lineText
      .setVisible(this.lineTime > 0)
      .setY(this.banner.y + (this.bannerTime > 0 ? this.banner.height + 6 : 6));
    const left = Math.ceil(TIMING.limit - fightSeconds(fight));
    this.timer.setVisible(left <= 20).setText(`${left}s`);
    this.drawHint();
  }

  private drawBoss(): void {
    const { fight, seconds, reducedMotion } = this;
    const { boss, player } = fight;
    // Spread out, because drawing one takes a slow phone most of a frame.
    if (this.drawn++ % 4 === 0) this.bossFrames.prepare();
    const beaten = fight.outcome === 'win';
    const open = fight.zones.some((z) => z.warn > 0 && z.shape !== 'gap') || beaten;
    const time = seconds * (0.5 + boss.stage * 0.25 + Number(fight.lastStand) * 0.5);
    const { key, eyes } = this.bossFrames.get(boss.stage, open, reducedMotion ? 0 : time);
    // It drops in from above while its first line is on screen.
    const late = this.running && !reducedMotion ? Math.max(0, 1 - seconds / 0.55) : 0;
    const y = boss.y - late * late * 220;
    // Harmless while it climbs back up after a slam.
    const alpha = !boss.ramming && boss.y > BOSS.home.y + 40 ? 0.45 : 1;
    const stretch = boss.ramming && !reducedMotion ? 1.12 : 1;
    // Shots land ten times a second, so a hit makes the boss glow steadily. Real flashing at that
    // speed can trigger seizures.
    const visible = !beaten || (reducedMotion && this.ending > 0);
    this.boss.setAlpha(beaten ? Math.max(0, this.ending / ENDING.win) : alpha);
    this.boss.setVisible(visible);
    this.glow.setVisible(visible && this.bossFlash > 0 && !reducedMotion);
    // A slow heartbeat, about once a second.
    const beat = 0.5 + 0.5 * Math.sin(seconds * 7);
    this.aura
      .setVisible(visible && fight.lastStand)
      .setAlpha(0.35 + (reducedMotion ? 0.1 : beat * 0.2));
    for (const image of [this.boss, this.glow, this.aura]) {
      const grow = image === this.aura ? 1.08 + (reducedMotion ? 0 : beat * 0.05) : 1;
      image.setTexture(key).setPosition(boss.x, y);
      image.setScale((PIXEL * grow) / stretch, PIXEL * grow * stretch);
    }
    this.pupils.setVisible(visible).setAlpha(this.boss.alpha).setPosition(boss.x, y);
    drawPupils(this.pupils, eyes, boss, player);
    // The room gets redder as the boss gets angrier.
    this.arena.setTint(fight.lastStand ? 0xff8f8f : boss.stage === 3 ? 0xffc4b4 : 0xffffff);
    for (const piece of this.pieces) {
      const age = ENDING.win - this.ending;
      piece.image.setPosition(piece.x + piece.vx * age, piece.y + piece.vy * age + 260 * age * age);
      piece.image.setRotation(piece.spin * age).setAlpha(Math.min(1, this.ending * 2));
    }
  }

  /** The beaten boss falls apart into pieces of its own picture. */
  private shatter(): void {
    if (this.reducedMotion) return;
    const { boss } = this.fight;
    const texture = this.boss.texture;
    const size = BOSS_SIZE / 6;
    for (let i = 0; i < 36; i++) {
      const [column, row] = [i % 6, Math.floor(i / 6)];
      const name = `piece-${i}`;
      if (!texture.has(name)) texture.add(name, 0, column * size, row * size, size, size);
      const x = (column - 2.5) * size * PIXEL;
      const y = (row - 2.5) * size * PIXEL;
      const image = this.add.image(boss.x + x, boss.y + y, texture.key, name);
      image.setScale(PIXEL).setDepth(DEPTH.boss);
      const push = 2 + ((i * 7) % 5) * 0.5;
      const spin = ((i * 5) % 7) - 3;
      this.pieces.push({ image, x: image.x, y: image.y, vx: x * push, vy: y * push - 90, spin });
    }
  }

  private drawShip(ahead: number): void {
    const { player, outcome } = this.fight;
    const alive = outcome !== 'lose';
    const { reducedMotion, seconds } = this;
    const blink = reducedMotion || Math.floor(seconds * 6) % 2 === 0;
    const faded = player.dashSafe > 0 || (player.hurt > 0 && blink);
    const step = PLAYER.dashDistance / PLAYER.dashTime;
    const x = player.x + (player.dash > 0 ? player.dashX * step * ahead : 0);
    const y = player.y + (player.dash > 0 ? player.dashY * step * ahead : 0);
    // Leaning into a turn makes the ship look alive.
    const lean = Math.min(1, Math.abs(x - this.shipX) / 5);
    this.shipLean += (lean - this.shipLean) * 0.2;
    this.shipX = x;
    this.ship.setVisible(alive).setPosition(x, y);
    this.ship.setScale(PIXEL * (1 - (reducedMotion ? 0 : this.shipLean * 0.22)), PIXEL);
    this.ship.setAlpha(faded ? 0.45 : 1);
    if (player.counter > 0) {
      this.ship.setTint(SIGNAL.dangerCore).setTintMode(Phaser.TintModes.SCREEN);
    } else this.ship.setTint(0xffffff).setTintMode(Phaser.TintModes.MULTIPLY);
    this.shipPen.setVisible(alive);
    drawShipParts(this.shipPen, player, reducedMotion ? 0 : seconds);
  }

  /** Thrown things rock from side to side, and gears roll. */
  private tumble(id: number): number {
    if (this.reducedMotion) return 0;
    const { prop } = this.options.config;
    if (prop === 'gear') return this.seconds * 4 + id;
    if (prop === 'orb') return 0;
    return Math.sin(this.seconds * 7 + id) * 0.3;
  }

  /** One thing at a time, and only in the first fight: first how to move, later how to dash. */
  private drawHint(): void {
    const time = this.seconds;
    const moving = time < 3.5;
    const show =
      this.fights === 1 && this.fight.outcome === null && (moving || time > 5) && time < 9;
    this.hint.setVisible(show && this.running);
    if (!show) return;
    const used = this.controls?.used;
    const touch = used ? used === 'touch' : window.matchMedia('(pointer: coarse)').matches;
    const move = touch ? 'DRAG TO MOVE' : 'MOUSE OR ARROWS TO MOVE';
    const dash = `${touch ? 'TAP' : 'CLICK OR SPACE'} = DASH\nTHROUGH DANGER`;
    this.hint.setText(moving ? move : dash);
  }

  /** Reuses images, so that bullets do not create garbage. */
  private place<T>(
    pool: Image[],
    texture: string,
    depth: number,
    items: readonly T[],
    update: (image: Image, item: T) => void,
  ): void {
    while (pool.length < items.length) pool.push(this.add.image(0, 0, texture).setDepth(depth));
    pool.forEach((image, i) => {
      const item = items[i];
      image.setVisible(item !== undefined);
      if (item !== undefined) update(image, item);
    });
  }

  private makeTextures(): void {
    const { arena, palette, prop } = this.options.config;
    const { picture, lights } = drawArena(arena, palette);
    this.lamps = lights;
    addPicture(this.textures, 'arena', picture);
    addPicture(this.textures, 'prop', drawProp(prop));
    addPicture(this.textures, 'dart', drawDart());
    addPicture(this.textures, 'ship', drawShip());
    makePixelFont(this);
    const zones = this.textures.addDynamicTexture('zones', ARENA.width, ARENA.height);
    if (!zones) throw new Error('Could not make the warnings layer');
    zones.setFilter(Phaser.Textures.FilterMode.NEAREST);
    this.zones = zones;
    const g = this.make.graphics({}, false);
    g.fillStyle(SIGNAL.playerDim).fillRect(0, 0, 6, 16);
    g.fillStyle(SIGNAL.player).fillRect(0, 0, 6, 12);
    g.fillStyle(0xeafff7).fillRect(2, 2, 2, 8);
    g.generateTexture('shot', 6, 16).clear();
    g.fillStyle(0xffffff).fillRect(0, 0, 6, 6);
    g.generateTexture('spark', 6, 6).destroy();
  }

  /** Shows the whole world in the middle of the canvas, whatever its size. */
  private fit(): void {
    const { width, height } = this.scale;
    const zoom = Math.min(width / WORLD.width, height / WORLD.height);
    const camera = this.cameras.main;
    camera.setViewport(0, 0, width, height).setZoom(zoom);
    camera.centerOn(WORLD.width / 2, WORLD.height / 2);
    camera.setBackgroundColor(this.theme.outside);
    const texts = [this.nameText, this.lineText, this.banner, this.hint, this.timer];
    for (const text of texts) text.setZoom(zoom);
  }
}
