import type { TranslationKey } from '../i18n/translate';
import { note } from './synth';
import type { Synth } from './synth';

export type EffectName =
  | 'jump'
  | 'land'
  | 'wall'
  | 'boulder'
  | 'beam'
  | 'fall'
  | 'rail'
  | 'spark'
  | 'gate'
  | 'rival'
  | 'tick'
  | 'go'
  | 'win'
  | 'star'
  | 'record'
  | 'tap'
  | 'back'
  | 'start'
  | 'pass'
  | 'clack'
  | 'pump';

/** value: which spark or star it is, or how loud the sound is. */
export interface EffectOptions {
  value?: number;
  pan?: number;
}

type Effect = (s: Synth, options: Required<EffectOptions>) => void;

const EFFECTS: Record<EffectName, Effect> = {
  jump(s) {
    s.tone({ wave: 'p25', from: 170, to: 640, duration: 0.17, volume: 0.34 });
    s.tone({ wave: 'p50', from: 85, to: 320, duration: 0.12, volume: 0.16 });
  },
  land(s, { value }) {
    s.tone({ wave: 'triangle', from: 170, to: 48, duration: 0.13, volume: 0.6 * value });
    s.hiss({ filter: 'lowpass', from: 900, to: 140, q: 0.7, duration: 0.09, volume: 0.4 * value });
  },
  wall(s) {
    s.hiss({ filter: 'lowpass', from: 4200, to: 160, q: 0.8, duration: 0.5, volume: 0.75 });
    s.tone({ wave: 'p50', from: 190, to: 34, duration: 0.4, volume: 0.42 });
    for (let i = 0; i < 9; i++) {
      const from = 250 + Math.random() * 1300;
      const duration = 0.04 + Math.random() * 0.05;
      const delay = 0.06 + Math.random() * 0.5;
      s.tone({ wave: 'p12', from, to: from * 0.5, duration, volume: 0.16, delay });
    }
  },
  boulder(s) {
    s.tone({ wave: 'triangle', from: 120, to: 26, duration: 0.65, volume: 0.6 });
    s.hiss({ filter: 'lowpass', from: 1300, to: 70, q: 0.9, duration: 0.75, volume: 0.6 });
    s.hiss({
      filter: 'lowpass',
      from: 600,
      to: 60,
      q: 1,
      duration: 0.4,
      volume: 0.45,
      delay: 0.16,
    });
  },
  beam(s) {
    s.tone({ wave: 'p50', from: 523, to: 515, duration: 0.6, volume: 0.24 });
    s.tone({ wave: 'p50', from: 741, to: 730, duration: 0.6, volume: 0.2 });
    s.tone({ wave: 'p50', from: 1187, to: 1169, duration: 0.6, volume: 0.14 });
    s.hiss({ filter: 'highpass', from: 3000, to: 1500, q: 0.7, duration: 0.12, volume: 0.5 });
  },
  fall(s) {
    for (let i = 0; i < 22; i++) {
      const from = 880 * 0.89 ** i * (i % 2 ? 1.12 : 1);
      s.tone({ wave: 'p25', from, duration: 0.05, volume: 0.3 * (1 - i / 30), delay: i * 0.042 });
    }
    s.hiss({ filter: 'bandpass', from: 1500, to: 180, q: 1, duration: 0.95, volume: 0.3 });
  },
  rail(s) {
    s.hiss({ filter: 'bandpass', from: 3000, to: 1700, q: 1, duration: 0.1, volume: 0.95 });
    s.tone({ wave: 'p12', from: 310, to: 200, duration: 0.08, volume: 0.4 });
  },
  spark(s, { value }) {
    const base = [72, 76, 79][value - 1] ?? 72;
    s.sequence('p25', [base, base + 7, base + 12], 0.055, 0.13, 0.26);
    if (value === 3) s.sequence('p12', [91, 96], 0.07, 0.22, 0.18, 0.17);
  },
  gate(s) {
    s.sequence('p25', [67, 74], 0.08, 0.13, 0.22);
  },
  rival(s) {
    s.sequence('p25', [67, 71, 74, 79], 0.065, 0.14, 0.24);
  },
  tick(s) {
    s.tone({ wave: 'p50', from: 440, duration: 0.1, volume: 0.28 });
  },
  go(s) {
    s.tone({ wave: 'p50', from: 880, duration: 0.24, volume: 0.26 });
    s.tone({ wave: 'p25', from: 1760, duration: 0.16, volume: 0.08 });
  },
  win(s) {
    s.sequence('p25', [60, 64, 67, 72, 76, 79], 0.085, 0.18, 0.26);
    for (const n of [72, 76, 79]) {
      s.tone({ wave: 'p50', from: note(n), duration: 0.8, volume: 0.13, delay: 0.54 });
    }
    s.tone({ wave: 'triangle', from: note(48), duration: 0.8, volume: 0.4, delay: 0.54 });
  },
  star(s, { value }) {
    const n = [76, 79, 84][value - 1] ?? 76;
    s.tone({ wave: 'p25', from: note(n), duration: 0.3, volume: 0.25 });
    s.tone({ wave: 'p12', from: note(n + 12), duration: 0.2, volume: 0.12, delay: 0.05 });
  },
  record(s) {
    s.sequence('p25', [72, 72, 72, 77, 0, 76, 77, 84], 0.09, 0.15, 0.24);
    s.tone({ wave: 'triangle', from: note(53), duration: 0.7, volume: 0.35, delay: 0.63 });
  },
  tap(s) {
    s.tone({ wave: 'p50', from: 660, duration: 0.045, volume: 0.22 });
  },
  back(s) {
    s.tone({ wave: 'p50', from: 440, to: 330, duration: 0.06, volume: 0.22 });
  },
  start(s) {
    s.sequence('p25', [64, 71, 76], 0.05, 0.1, 0.2);
  },
  pass(s, { value, pan }) {
    const volume = 1.1 * value;
    s.hiss({
      filter: 'bandpass',
      from: 450,
      to: 2600,
      q: 0.8,
      duration: 0.24,
      volume,
      pan: pan * 0.8,
    });
  },
  clack(s, { value }) {
    s.tone({ wave: 'p50', from: 150, to: 92, duration: 0.09, volume: 0.5 * value });
    s.hiss({ filter: 'bandpass', from: 1900, to: 900, q: 1, duration: 0.07, volume: 0.8 * value });
  },
  pump(s, { value }) {
    s.hiss({ filter: 'bandpass', from: 380, to: 1500, q: 1, duration: 0.2, volume: 0.8 * value });
    s.tone({ wave: 'triangle', from: 75, to: 150, duration: 0.14, volume: 0.4 * value });
  },
};

export function playEffect(synth: Synth, name: EffectName, options: EffectOptions = {}): void {
  EFFECTS[name](synth, { value: options.value ?? 1, pan: options.pan ?? 0 });
}

/** Effects that can be listened to in the settings. */
export const SAMPLES: readonly [EffectName, TranslationKey][] = [
  ['jump', 'effect.jump'],
  ['land', 'effect.land'],
  ['wall', 'effect.wall'],
  ['boulder', 'effect.boulder'],
  ['beam', 'effect.beam'],
  ['fall', 'effect.fall'],
  ['rail', 'effect.rail'],
  ['spark', 'effect.spark'],
  ['rival', 'effect.rival'],
  ['clack', 'effect.clack'],
  ['pump', 'effect.pump'],
  ['win', 'effect.win'],
  ['record', 'effect.record'],
];
