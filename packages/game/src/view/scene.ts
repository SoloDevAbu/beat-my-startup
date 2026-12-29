import type { AttackId, BossConfig, PlayStats } from '@bms/shared';
import type { GameEvent } from '@bms/shared/game';
import * as Phaser from 'phaser';
import { DT, PLAYER, TIMING, WORLD } from '../sim/constants.ts';
import { createFight, fightSeconds, fightStats, stepFight } from '../sim/fight.ts';
import type { Fight, FightInput, SimEvent } from '../sim/types.ts';
import { makeTheme, SIGNAL, type Theme } from './colors.ts';
import type { Controls } from './controls.ts';
import { drawArena, drawBars, drawBoss, drawFrame, drawPlayer, drawZones } from './draw.ts';

type Image = Phaser.GameObjects.Image;
type Pen = Phaser.GameObjects.Graphics;
type Text = Phaser.GameObjects.Text;

export interface SceneOptions {
  config: BossConfig;
  onEvent: (event: GameEvent) => void;
  reducedMotion: boolean;
  /** Replaces the person's input. Used by recordings and tests. */
  driver?: ((fight: Fight) => FightInput) | undefined;
  /** When true, time moves only through `advance`. */
  manualClock?: boolean | undefined;
}

const FONT = 'ui-monospace, Menlo, Consolas, monospace';
/** Seconds between the last hit and the `ended` event, so the ending can be seen. */
const ENDING = { win: 1.1, lose: 0.9 };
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
  private fights = 0;
  private lastHitBy: AttackId | null = null;

  private zones!: Pen;
  private boss!: Pen;
  private ship!: Pen;
  private bars!: Pen;
  private hurtFlash!: Phaser.GameObjects.Rectangle;
  private nameText!: Text;
  private lineText!: Text;
  private banner!: Text;
  private hint!: Text;
  private timer!: Text;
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
    const pen = (depth: number) => this.add.graphics().setDepth(depth);
    drawArena(pen(-1), this.theme);
    this.zones = pen(DEPTH.zones);
    this.boss = pen(DEPTH.boss);
    this.ship = pen(DEPTH.ship);
    this.bars = pen(DEPTH.hud);
    drawFrame(pen(DEPTH.frame), this.theme);
    this.sparks = this.add
      .particles(0, 0, 'spark', {
        speed: { min: 60, max: 260 },
        lifespan: { min: 180, max: 480 },
        scale: { start: 1, end: 0 },
        emitting: false,
      })
      .setDepth(DEPTH.sparks);
    this.hurtFlash = this.add
      .rectangle(0, 0, WORLD.width, WORLD.height, SIGNAL.danger)
      .setOrigin(0)
      .setAlpha(0)
      .setDepth(DEPTH.line);
    const middle = WORLD.width / 2;
    this.lineText = this.makeText(middle, 200, 14, SIGNAL.text, DEPTH.line).setWordWrapWidth(320);
    this.hint = this.makeText(middle, 566, 14, SIGNAL.player, DEPTH.line);
    this.banner = this.makeText(middle, 194, 17, SIGNAL.warning, DEPTH.line);
    this.nameText = this.makeText(12, 9, 14, SIGNAL.text, DEPTH.hud).setOrigin(0);
    this.nameText.setText(this.options.config.bossName);
    this.timer = this.makeText(348, 52, 16, SIGNAL.warning, DEPTH.hud).setOrigin(1, 0);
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
      this.options.onEvent({
        type: 'failed',
        message: error instanceof Error ? error.message : 'Unknown error',
      });
    }
  }

  private play(delta: number): void {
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
        this.burst(event.x, event.y, 8, SIGNAL.danger);
        break;
      case 'blast':
        this.shake(0.004, 120);
        this.burst(event.x, event.y, 8, SIGNAL.danger);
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
          this.burst(boss.x, boss.y, 70, this.theme.boss);
          this.say(config.defeatLine, 5);
        } else {
          this.burst(player.x, player.y, 40, SIGNAL.player);
          this.say(config.victoryLine, 5);
          this.explainLoss();
        }
        break;
    }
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
    drawZones(this.zones, fight);
    const beaten = fight.outcome === 'win';
    this.boss.setVisible(!beaten || this.ending > 0);
    drawBoss(this.boss, fight, theme, this.seconds, this.bossFlash > 0);
    if (beaten) this.boss.setAlpha(Math.max(0, this.ending / ENDING.win));
    this.ship.setVisible(fight.outcome !== 'lose');
    drawPlayer(this.ship, fight.player, this.reducedMotion ? 0 : this.seconds);
    drawBars(this.bars, fight, theme, this.shownHp);
    this.place(this.shots, 'shot', DEPTH.shots, fight.shots, (image, s) => {
      image.setPosition(s.x, s.y - PLAYER.shotSpeed * moving);
    });
    this.place(this.bullets, 'bullet', DEPTH.bullets, fight.bullets, (image, b) => {
      image.setTexture(b.kind === 'homing' ? 'homing' : 'bullet');
      image.setRotation(b.kind === 'homing' ? Math.atan2(b.vy, b.vx) : 0);
      image.setPosition(b.x + b.vx * moving, b.y + b.vy * moving);
      image.setDisplaySize(b.radius * 2.4, b.radius * 2.4);
    });
    this.banner.setVisible(this.bannerTime > 0);
    this.lineText
      .setVisible(this.lineTime > 0)
      .setY(this.banner.y + (this.bannerTime > 0 ? this.banner.height + 6 : 6));
    const left = Math.ceil(TIMING.limit - fightSeconds(fight));
    this.timer.setVisible(left <= 20).setText(`${left}s`);
    this.drawHint();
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

  private makeText(x: number, y: number, size: number, color: number, depth: number): Text {
    return this.add
      .text(x, y, '', {
        fontFamily: FONT,
        fontSize: `${size}px`,
        fontStyle: 'bold',
        color: `#${color.toString(16).padStart(6, '0')}`,
        align: 'center',
        stroke: '#0a0a0a',
        strokeThickness: 4,
      })
      .setOrigin(0.5, 0)
      .setDepth(depth);
  }

  private makeTextures(): void {
    const g = this.make.graphics({}, false);
    const { danger, dangerCore, player } = SIGNAL;
    g.fillStyle(0x14060a).fillCircle(40, 40, 40);
    g.fillStyle(danger).fillCircle(40, 40, 34);
    g.fillStyle(dangerCore).fillCircle(40, 40, 19);
    g.generateTexture('bullet', 80, 80).clear();
    // Homing bullets can be shot down, so they look different: a dart that points where it flies.
    g.fillStyle(0x14060a).fillTriangle(0, 0, 0, 80, 80, 40);
    g.fillStyle(danger).fillTriangle(6, 9, 6, 71, 70, 40);
    g.fillStyle(dangerCore).fillTriangle(14, 26, 14, 54, 44, 40);
    g.generateTexture('homing', 80, 80).clear();
    g.fillStyle(player).fillRect(0, 0, 4, 14);
    g.generateTexture('shot', 4, 14).clear();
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
    for (const text of texts) text.setResolution(Math.max(1, Math.ceil(zoom)));
  }
}
