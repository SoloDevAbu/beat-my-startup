import type { Blip } from './effects.ts';
import { frequency, type Song, STEPS_PER_BAR } from './song.ts';

const FADE = 0.02;

/** The instruments. They play on a live context and, in tests, on an offline one. */
export class Synth {
  readonly context: BaseAudioContext;
  private readonly limiter: DynamicsCompressorNode;
  private readonly out: GainNode;
  private readonly waves: Readonly<Record<'pulse' | 'thin', PeriodicWave>>;
  private readonly noise: AudioBuffer;
  private music: GainNode;

  constructor(context: BaseAudioContext, volume: number) {
    this.context = context;
    this.out = context.createGain();
    this.out.gain.value = volume;
    this.out.connect(context.destination);
    // Keeps loud moments from crackling.
    this.limiter = context.createDynamicsCompressor();
    this.limiter.threshold.value = -14;
    this.limiter.ratio.value = 8;
    this.limiter.attack.value = 0.003;
    this.limiter.release.value = 0.12;
    this.limiter.connect(this.out);
    this.music = this.newMusic();
    this.waves = { pulse: pulseWave(context, 0.25), thin: pulseWave(context, 0.125) };
    this.noise = context.createBuffer(1, context.sampleRate, context.sampleRate);
    const data = this.noise.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  }

  setVolume(volume: number): void {
    this.out.gain.setTargetAtTime(volume, this.context.currentTime, FADE);
  }

  /** Sends everything to one more place, for example a recording. */
  connect(node: AudioNode): void {
    this.out.connect(node);
  }

  /** Silences the notes that are already planned. */
  dropMusic(): void {
    const old = this.music;
    old.gain.setTargetAtTime(0, this.context.currentTime, FADE);
    setTimeout(() => old.disconnect(), 500);
    this.music = this.newMusic();
  }

  private newMusic(): GainNode {
    const music = this.context.createGain();
    music.gain.value = 0.5;
    music.connect(this.limiter);
    return music;
  }

  playEffect(blips: readonly Blip[], at: number): void {
    for (const blip of blips) this.blip(blip, at, this.limiter);
  }

  /** Plays one sixteenth of the song and returns how many seconds it lasts. */
  playStep(song: Song, stage: 1 | 2 | 3, step: number, at: number): number {
    const { beatsPerMinute, lead, chords, bass, drums } = song[stage - 1] ?? song[0];
    const length = 60 / beatsPerMinute / 4;
    const i = step % drums.length;
    const tone = (
      note: number | null | undefined,
      wave: Blip['wave'],
      steps: number,
      volume: number,
    ) => {
      if (note === null || note === undefined) return;
      const hz = frequency(note);
      this.blip({ wave, from: hz, to: hz, at: 0, length: length * steps, volume }, at, this.music);
    };
    tone(bass[i], 'triangle', 1.7, 0.5);
    tone(chords?.[i], 'thin', 0.8, i % 4 === 0 ? 0.07 : 0.045);
    tone(lead?.[i], 'pulse', 2.4, 0.16);
    const hit = drums[i];
    const drum = (blip: Omit<Blip, 'at'>) => this.blip({ ...blip, at: 0 }, at, this.music);
    if (hit === 'k') {
      drum({ wave: 'triangle', from: 160, to: 42, length: 0.14, volume: 0.75 });
    } else if (hit === 's') {
      drum({ wave: 'noise', from: 2_600, to: 1_200, length: 0.12, volume: 0.32 });
      drum({ wave: 'triangle', from: 220, to: 120, length: 0.08, volume: 0.3 });
    } else if (hit === 'h') {
      const open = i % STEPS_PER_BAR === STEPS_PER_BAR - 2;
      drum({ wave: 'noise', from: 8_000, to: 7_000, length: open ? 0.09 : 0.035, volume: 0.1 });
    }
    return length;
  }

  private blip({ wave, from, to, at, length, volume }: Blip, start: number, target: AudioNode) {
    const { context } = this;
    const begin = start + at;
    const end = begin + length;
    const gain = context.createGain();
    gain.gain.setValueAtTime(0, begin);
    gain.gain.linearRampToValueAtTime(volume, begin + 0.004);
    gain.gain.exponentialRampToValueAtTime(0.0008, end);
    gain.connect(target);
    if (wave === 'noise') {
      const source = context.createBufferSource();
      source.buffer = this.noise;
      source.loop = true;
      const filter = context.createBiquadFilter();
      filter.type = from > 6_000 ? 'highpass' : 'lowpass';
      slide(filter.frequency, from, to, begin, end);
      source.connect(filter).connect(gain);
      source.start(begin, Math.random() * 0.8);
      source.stop(end);
      source.onended = () => gain.disconnect();
      return;
    }
    const source = context.createOscillator();
    if (wave === 'triangle') source.type = 'triangle';
    else source.setPeriodicWave(this.waves[wave]);
    slide(source.frequency, from, to, begin, end);
    source.connect(gain);
    source.start(begin);
    source.stop(end);
    source.onended = () => gain.disconnect();
  }
}

function slide(param: AudioParam, from: number, to: number, begin: number, end: number): void {
  param.setValueAtTime(from, begin);
  if (to !== from) param.exponentialRampToValueAtTime(to, end);
}

/** The thin square sound of old game consoles. `duty` is the share of time that it is high. */
function pulseWave(context: BaseAudioContext, duty: number): PeriodicWave {
  const count = 32;
  const real = new Float32Array(count);
  const imag = new Float32Array(count);
  for (let n = 1; n < count; n++) {
    real[n] = Math.sin(2 * Math.PI * n * duty) / (Math.PI * n);
    imag[n] = (1 - Math.cos(2 * Math.PI * n * duty)) / (Math.PI * n);
  }
  return context.createPeriodicWave(real, imag);
}
