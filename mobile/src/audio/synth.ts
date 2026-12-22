import { clamp, createRandom } from '@void-roll/level-generator';
import type {
  AudioContext,
  AudioNode,
  AudioParam,
  BiquadFilterType,
  OscillatorType,
} from 'react-native-audio-api';

export type PulseWave = 'p12' | 'p25' | 'p50';
type Wave = PulseWave | OscillatorType;

/** Frequency of a MIDI note. */
export const note = (number: number): number => 440 * 2 ** ((number - 69) / 12);

export interface ToneOptions {
  wave: Wave;
  from: number;
  to?: number;
  duration: number;
  volume: number;
  /** Seconds from now. */
  delay?: number;
  output?: AudioNode;
}

export interface HissOptions {
  filter: BiquadFilterType;
  from: number;
  to: number;
  q: number;
  duration: number;
  volume: number;
  delay?: number;
  output?: AudioNode;
  /** From -1 on the left to 1 on the right. */
  pan?: number;
}

const HARMONICS = 40;
const CRUSH_STEPS = 30;
const CURVE_SIZE = 2049;

const curveOf = (shape: (x: number) => number): Float32Array =>
  Float32Array.from({ length: CURVE_SIZE }, (_, i) => shape((i / (CURVE_SIZE - 1)) * 2 - 1));

/** The building blocks of every sound. There are no audio files. */
export class Synth {
  readonly effects: AudioNode;
  readonly rolling: AudioNode;
  readonly music: AudioNode;
  readonly musicVolume: AudioParam;
  readonly musicTone: AudioParam;
  private readonly noise;
  private readonly waves;

  constructor(readonly context: AudioContext) {
    // Loud moments are rounded off instead of clipping.
    const limiter = context.createWaveShaper();
    limiter.curve = curveOf((x) => Math.tanh(x * 1.3) / Math.tanh(1.3));
    limiter.connect(context.destination);
    const output = this.gain(0.6, limiter);

    // Few loudness steps, like in old consoles.
    const crusher = context.createWaveShaper();
    crusher.curve = curveOf((x) => Math.round(x * CRUSH_STEPS) / CRUSH_STEPS);
    crusher.connect(output);
    this.effects = this.gain(1.2, crusher);
    this.rolling = this.gain(0.55, output);

    const tone = context.createBiquadFilter();
    tone.type = 'lowpass';
    tone.frequency.value = 900;
    tone.connect(output);
    const music = this.gain(0, tone);
    this.music = music;
    this.musicVolume = music.gain;
    this.musicTone = tone.frequency;

    this.noise = this.createNoise();
    this.waves = {
      p12: this.createPulse(0.125),
      p25: this.createPulse(0.25),
      p50: this.createPulse(0.5),
    };
  }

  get now(): number {
    return this.context.currentTime;
  }

  gain(value: number, output: AudioNode) {
    const node = this.context.createGain();
    node.gain.value = value;
    node.connect(output);
    return node;
  }

  /** A random value held for several samples. */
  private createNoise() {
    const { sampleRate } = this.context;
    const buffer = this.context.createBuffer(1, sampleRate * 2, sampleRate);
    const samples = new Float32Array(sampleRate * 2);
    const random = createRandom(7);
    let value = 0;
    for (let i = 0; i < samples.length; i++) {
      if (i % 4 === 0) value = random() < 0.5 ? -0.6 : 0.6;
      samples[i] = value;
    }
    buffer.copyToChannel(samples, 0);
    return buffer;
  }

  private createPulse(width: number) {
    const real = Float32Array.from({ length: HARMONICS }, (_, n) =>
      n ? (2 / (n * Math.PI)) * Math.sin(Math.PI * n * width) : 0,
    );
    return this.context.createPeriodicWave(real, new Float32Array(HARMONICS));
  }

  private envelope(volume: number, start: number, duration: number, output: AudioNode, hold = 0) {
    const node = this.context.createGain();
    node.gain.setValueAtTime(0, start);
    node.gain.linearRampToValueAtTime(volume, start + 0.004);
    if (hold > 0.004) node.gain.setValueAtTime(volume, start + hold);
    node.gain.exponentialRampToValueAtTime(0.0008, start + duration);
    node.connect(output);
    return node;
  }

  tone({ wave, from, to = from, duration, volume, delay = 0, output = this.effects }: ToneOptions) {
    const start = this.now + delay;
    const source = this.context.createOscillator();
    if (wave === 'p12' || wave === 'p25' || wave === 'p50')
      source.setPeriodicWave(this.waves[wave]);
    else source.type = wave;
    source.frequency.setValueAtTime(from, start);
    if (to !== from) {
      source.frequency.exponentialRampToValueAtTime(Math.max(20, to), start + duration);
    }
    source.connect(this.envelope(volume, start, duration, output, duration * 0.3));
    source.start(start);
    source.stop(start + duration + 0.02);
  }

  hiss({ filter, from, to, q, duration, volume, delay = 0, output, pan = 0 }: HissOptions) {
    const start = this.now + delay;
    const source = this.context.createBufferSource();
    source.buffer = this.noise;
    source.loop = true;
    const shape = this.context.createBiquadFilter();
    shape.type = filter;
    shape.Q.value = q;
    shape.frequency.setValueAtTime(from, start);
    shape.frequency.exponentialRampToValueAtTime(Math.max(30, to), start + duration);
    let target = output ?? this.effects;
    if (pan) {
      const panner = this.context.createStereoPanner();
      panner.pan.value = clamp(pan, -1, 1);
      panner.connect(target);
      target = panner;
    }
    source.connect(shape);
    shape.connect(this.envelope(volume, start, duration, target));
    source.start(start, Math.random());
    source.stop(start + duration + 0.02);
  }

  /** Notes one after another; 0 is a rest. */
  sequence(
    wave: Wave,
    notes: readonly number[],
    step: number,
    duration: number,
    volume: number,
    delay = 0,
  ) {
    notes.forEach((n, i) => {
      if (n) this.tone({ wave, from: note(n), duration, volume, delay: delay + i * step });
    });
  }

  /** Endless noise that only changes its loudness and pitch. */
  loop(filter: BiquadFilterType, frequency: number, q: number) {
    const source = this.context.createBufferSource();
    source.buffer = this.noise;
    source.loop = true;
    const shape = this.context.createBiquadFilter();
    shape.type = filter;
    shape.frequency.value = frequency;
    shape.Q.value = q;
    const volume = this.gain(0, this.rolling);
    source.connect(shape);
    shape.connect(volume);
    source.start();
    return { volume: volume.gain, frequency: shape.frequency };
  }

  /** Moves a value smoothly, `time` is about a third of the way there. */
  slide(param: AudioParam, value: number, time = 0.05): void {
    param.setTargetAtTime(value, this.now, time);
  }
}
