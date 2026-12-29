import { EFFECTS, type EffectName } from './effects.ts';
import type { Song } from './song.ts';
import { Synth } from './synth.ts';

/** Notes are planned this many seconds ahead, so that a slow frame never makes the music stumble. */
const AHEAD = 0.18;
/** The same effect twice within this time is one effect. */
const TOO_SOON = 0.04;
const VOLUME = 1.2;
/** Sound that has not come on after this many milliseconds is probably missing or blocked. */
const START_WAIT = 300;

/** Plays the music and the effects. Both are made while playing, so there are no sound files. */
export class Sound {
  private readonly song: Song;
  private muted: boolean;
  private context: AudioContext | null = null;
  private synth: Synth | null = null;
  private recorder: MediaStreamAudioDestinationNode | null = null;
  /** True when the browser cannot play sound, and after `destroy`. */
  private off = false;
  private musicOn = false;
  /** True when sound did not come on in time once. */
  private late = false;
  /** True while the page has paused the game. */
  private paused = false;
  private stage: 1 | 2 | 3 = 1;
  private step = 0;
  private nextStepAt = 0;
  private readonly lastPlayed = new Map<EffectName, number>();

  constructor(song: Song, muted: boolean) {
    this.song = song;
    this.muted = muted;
  }

  /** Starts the song from the beginning. Browsers allow sound only after a tap or a key press. */
  start(): void {
    const context = this.open();
    if (!context) return;
    this.resume();
    this.stopMusic();
    this.stage = 1;
    this.step = 0;
    this.nextStepAt = context.currentTime + 0.05;
    this.musicOn = true;
  }

  /**
   * Calls `then` once sound has come on, which takes a moment the first time and after a pause. A
   * device without sound delays only its first fight.
   */
  whenOn(then: () => void): void {
    const { context } = this;
    if (!context || context.state === 'running' || this.late) {
      then();
      return;
    }
    const go = () => {
      context.removeEventListener('statechange', check);
      clearTimeout(timer);
      then();
    };
    const check = () => context.state === 'running' && go();
    const timer = setTimeout(() => {
      this.late = true;
      go();
    }, START_WAIT);
    context.addEventListener('statechange', check);
  }

  setStage(stage: 1 | 2 | 3): void {
    this.stage = stage;
  }

  stopMusic(): void {
    if (!this.musicOn) return;
    this.musicOn = false;
    this.synth?.dropMusic();
  }

  /** `pitch` 2 is one octave higher. */
  play(name: EffectName, pitch = 1): void {
    const { context } = this;
    // A sleeping context would save up all effects and play them at once later.
    if (context?.state !== 'running') return;
    const now = context.currentTime;
    if (now - (this.lastPlayed.get(name) ?? -1) < TOO_SOON) return;
    this.lastPlayed.set(name, now);
    const blips = EFFECTS[name];
    this.synth?.playEffect(
      pitch === 1
        ? blips
        : blips.map((blip) => ({ ...blip, from: blip.from * pitch, to: blip.to * pitch })),
      now,
    );
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
    this.synth?.setVolume(muted ? 0 : VOLUME);
    // A tap on the button may wake up sound that the phone has stopped, for example for a call.
    if (!muted && !this.paused) this.resume();
  }

  pause(): void {
    this.paused = true;
    this.context?.suspend().catch(() => {});
  }

  resume(): void {
    this.paused = false;
    this.context?.resume().catch(() => {});
  }

  /**
   * What the player hears, for a clip. Each caller gets its own track and may stop it. Null while
   * sound is not on, because Firefox writes no video until a sound track delivers something.
   */
  track(): MediaStreamTrack | null {
    const { context } = this;
    if (context?.state !== 'running') return null;
    if (!this.recorder) {
      this.recorder = context.createMediaStreamDestination();
      this.synth?.connect(this.recorder);
    }
    return this.recorder.stream.getAudioTracks()[0]?.clone() ?? null;
  }

  destroy(): void {
    this.stopMusic();
    this.off = true;
    this.context?.close().catch(() => {});
    this.context = null;
    this.synth = null;
  }

  /** A browser without sound still gets the fight. */
  private open(): AudioContext | null {
    if (this.context || this.off) return this.context;
    try {
      const context = new AudioContext();
      this.synth = new Synth(context, this.muted ? 0 : VOLUME);
      // Phones stop sound for calls and alarms. Go on when that is over.
      context.addEventListener('statechange', () => {
        const stopped = context.state !== 'running' && context.state !== 'closed';
        if (stopped && this.musicOn && !this.paused) this.resume();
      });
      this.context = context;
    } catch {
      this.off = true;
      this.context = null;
    }
    return this.context;
  }

  /**
   * Plans the next notes. The fight calls this for every frame, so the music stops with the fight
   * when a browser stops drawing it, for example in a frame that is scrolled out of view.
   */
  update(): void {
    const { context, synth } = this;
    if (!context || !synth || !this.musicOn) return;
    // After a long gap, go on from here instead of rushing through what was missed.
    if (this.nextStepAt < context.currentTime - 0.1) this.nextStepAt = context.currentTime + 0.02;
    while (this.nextStepAt < context.currentTime + AHEAD) {
      this.nextStepAt += synth.playStep(this.song, this.stage, this.step, this.nextStepAt);
      this.step++;
    }
  }
}
