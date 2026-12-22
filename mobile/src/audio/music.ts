import { hashPair } from '@void-roll/level-generator';
import type { Biome, Tune } from '@void-roll/level-generator';
import type { TranslationKey } from '../i18n/translate';
import { note } from './synth';
import type { Synth } from './synth';

export const TUNE_KEYS: readonly TranslationKey[] = [
  'tune.byLocation',
  'tune.pulse',
  'tune.drift',
  'tune.arcade',
  'tune.deep',
];

interface Song {
  root: number;
  scale: readonly number[];
  bass: readonly number[];
}

/** One song per location, in the order of the biomes. */
const SONGS: readonly Song[] = [
  { root: 45, scale: [0, 3, 5, 7, 10], bass: [0, 0, 3, 2] },
  { root: 38, scale: [0, 1, 5, 7, 8], bass: [0, 1, 0, 3] },
  { root: 42, scale: [0, 3, 7, 10, 14], bass: [0, 2, 0, 1] },
  { root: 43, scale: [0, 4, 6, 7, 11], bass: [0, 3, 1, 0] },
  { root: 36, scale: [0, 3, 6, 7, 11], bass: [0, 0, 1, 3] },
  { root: 40, scale: [0, 2, 3, 7, 9], bass: [0, 3, 2, 1] },
  { root: 43, scale: [0, 2, 4, 7, 9], bass: [0, 3, 1, 2] },
  { root: 33, scale: [0, 1, 6, 7, 11], bass: [0, 1, 0, 2] },
];
const MAJOR = [
  [0, 4, 7, 12],
  [-3, 0, 4, 9],
  [-7, -3, 0, 5],
  [-5, -1, 2, 7],
] as const;
const MINOR = [
  [0, 3, 7, 12],
  [-4, 0, 3, 8],
  [-7, -4, 0, 5],
  [-2, 2, 5, 10],
] as const;
/** Beats per minute at rest, and how much every m/s adds. */
const TEMPO: Record<Tune, readonly [number, number]> = {
  0: [88, 2.3],
  1: [96, 2.2],
  2: [62, 1],
  3: [104, 2.4],
  4: [78, 1.6],
};
const LOOK_AHEAD = 0.16;

export interface MusicState {
  running: boolean;
  biome: Biome;
  speed: number;
  /** From 0 to 1: clean rolling opens up more layers. */
  power: number;
  tune: Tune;
}

interface Step {
  s: Synth;
  /** Sixteenth of the bar. */
  q: number;
  bar: number;
  delay: number;
  power: number;
  chance: number;
  chord: readonly number[];
}

const pick = ({ chord, chance }: Step, salt: number): number =>
  chord[Math.floor(chance * salt) % 4]!;

/** Steady four on the floor. */
function pulse(step: Step): void {
  const { s, q, delay, power, chance, chord } = step;
  const common = { delay, output: s.music };
  if (q % 4 === 0)
    s.tone({ wave: 'sine', from: 140, to: 40, duration: 0.14, volume: 0.75, ...common });
  if (q % 4 === 2) {
    s.tone({
      wave: 'triangle',
      from: note(33 + chord[0]!),
      duration: 0.16,
      volume: 0.5,
      ...common,
    });
    if (power > 0.4) {
      s.hiss({
        filter: 'highpass',
        from: 7000,
        to: 7000,
        q: 0.7,
        duration: 0.04,
        volume: 0.22,
        ...common,
      });
    }
  }
  if (q % 2 === 1 && chance > 0.35) {
    const volume = 0.13 + 0.07 * power;
    s.tone({ wave: 'p12', from: note(57 + pick(step, 97)), duration: 0.08, volume, ...common });
  }
  if (power > 0.65 && (q === 4 || q === 12)) {
    s.hiss({
      filter: 'bandpass',
      from: 1800,
      to: 1200,
      q: 0.8,
      duration: 0.1,
      volume: 0.34,
      ...common,
    });
  }
}

/** Slow chords, no drums. */
function drift(step: Step): void {
  const { s, q, delay, power, chance, chord } = step;
  const common = { delay, output: s.music };
  if (q === 0) {
    for (const n of chord) {
      s.tone({ wave: 'triangle', from: note(48 + n), duration: 2.1, volume: 0.16, ...common });
    }
    s.tone({ wave: 'sine', from: note(36 + chord[0]!), duration: 1.8, volume: 0.4, ...common });
  }
  if (q % 4 === 2 && chance > 0.35) {
    const volume = 0.12 + 0.06 * power;
    s.tone({ wave: 'sine', from: note(72 + pick(step, 89)), duration: 0.9, volume, ...common });
  }
}

/** Bright running notes. */
function arcade({ s, q, delay, power, chance, chord }: Step): void {
  const common = { delay, output: s.music };
  const n = 60 + chord[[0, 1, 2, 3, 2, 1, 2, 3][q % 8]!]! + (q > 11 ? 12 : 0);
  s.tone({ wave: 'p25', from: note(n), duration: 0.08, volume: 0.17, ...common });
  if ([0, 3, 6, 8, 11, 14].includes(q)) {
    s.tone({
      wave: 'triangle',
      from: note(36 + chord[0]!),
      duration: 0.13,
      volume: 0.5,
      ...common,
    });
  }
  if (q % 8 === 0)
    s.tone({ wave: 'sine', from: 130, to: 42, duration: 0.1, volume: 0.5, ...common });
  if (power > 0.3 && q % 8 === 4) {
    s.hiss({
      filter: 'bandpass',
      from: 2000,
      to: 1300,
      q: 0.8,
      duration: 0.08,
      volume: 0.3,
      ...common,
    });
  }
  if (power > 0.6 && q % 4 === 0 && chance > 0.4) {
    s.tone({ wave: 'p50', from: note(n + 12), duration: 0.2, volume: 0.09, ...common });
  }
}

/** Low and sparse. */
function deep(step: Step): void {
  const { s, q, delay, power, chance, chord } = step;
  const common = { delay, output: s.music };
  if ([0, 7, 10].includes(q)) {
    const duration = q ? 0.16 : 0.34;
    s.tone({ wave: 'p50', from: note(28 + chord[0]!), duration, volume: 0.3, ...common });
  }
  if (q === 0 || q === 10) {
    s.tone({ wave: 'sine', from: 110, to: 34, duration: 0.2, volume: 0.75, ...common });
  }
  if (power > 0.3 && (q === 4 || q === 12)) {
    s.hiss({
      filter: 'bandpass',
      from: 900,
      to: 500,
      q: 1,
      duration: 0.12,
      volume: 0.45,
      ...common,
    });
  }
  if (q % 8 === 6 && chance > 0.4) {
    s.tone({
      wave: 'sine',
      from: note(64 + pick(step, 83)),
      duration: 0.7,
      volume: 0.13,
      ...common,
    });
  }
}

const TUNES: Partial<Record<Tune, (step: Step) => void>> = {
  1: pulse,
  2: drift,
  3: arcade,
  4: deep,
};

/** A step sequencer. The tempo follows the speed of the ball. */
export class Music {
  private step = 0;
  private next = 0;
  private playing = false;

  constructor(private readonly synth: Synth) {}

  stop(): void {
    if (!this.playing) return;
    this.playing = false;
    this.synth.slide(this.synth.musicVolume, 0, 0.08);
  }

  /** Called every frame: schedules the notes of the next moment. */
  update(state: MusicState): void {
    const { synth } = this;
    const { now } = synth;
    if (!this.playing) {
      this.playing = true;
      this.next = now + 0.06;
      this.step = 0;
    }
    if (this.next < now - 0.2) this.next = now + 0.03;
    const { running, power, speed, tune } = state;
    synth.slide(synth.musicVolume, running ? 0.5 : 0.3, 0.3);
    synth.slide(synth.musicTone, running ? 800 + 4200 * power : 650, 0.4);
    const [rest, perSpeed] = TEMPO[tune];
    const calm = tune ? 70 : 76;
    while (this.next < now + LOOK_AHEAD) {
      this.playStep(state, Math.max(0, this.next - now));
      this.next += 60 / (running ? rest + speed * perSpeed : calm) / 4;
      this.step++;
    }
  }

  private playStep({ running, biome, power, tune }: MusicState, delay: number): void {
    const q = this.step % 16;
    const bar = Math.floor(this.step / 16) % 4;
    const chance = hashPair((this.step % 64) + biome * 97, 5);
    const play = TUNES[tune];
    if (!play) {
      this.playLocation(SONGS[biome]!, { q, bar, delay, chance, running, power, biome });
      return;
    }
    if (!running && q % 2 !== 0) return;
    const chord = (tune === 3 ? MAJOR : MINOR)[bar]!;
    play({ s: this.synth, q, bar, delay, power: running ? power : 0, chance, chord });
  }

  private playLocation(
    song: Song,
    at: {
      q: number;
      bar: number;
      delay: number;
      chance: number;
      running: boolean;
      power: number;
      biome: Biome;
    },
  ): void {
    const { synth: s } = this;
    const { q, bar, delay, chance, running, power, biome } = at;
    const common = { delay, output: s.music };
    if (running ? [0, 3, 6, 8, 11, 14].includes(q) : q % 8 === 0) {
      const root = note(song.root + song.scale[song.bass[bar]!]!);
      const duration = running ? 0.17 : 0.5;
      s.tone({ wave: 'triangle', from: root, duration, volume: 0.5, ...common });
    }
    if (running ? q % 2 === 0 && chance > 0.22 : q % 4 === 2 && chance > 0.3) {
      const degree = Math.floor(hashPair((this.step % 32) + biome * 31, 9) * 5);
      const n = song.root + 24 + song.scale[degree]! + (chance > 0.8 ? 12 : 0);
      const duration = running ? 0.11 : 0.3;
      const volume = running ? 0.1 + 0.1 * power : 0.1;
      s.tone({ wave: 'p25', from: note(n), duration, volume, ...common });
    }
    if (!running) return;
    if (power > 0.25 && q % 8 === 0) {
      s.tone({ wave: 'sine', from: 130, to: 42, duration: 0.12, volume: 0.65, ...common });
    }
    if (power > 0.5 && q % 8 === 4) {
      s.hiss({
        filter: 'bandpass',
        from: 1800,
        to: 1200,
        q: 0.8,
        duration: 0.09,
        volume: 0.32,
        ...common,
      });
    }
    if (power > 0.75 && q % 4 === 2) {
      s.hiss({
        filter: 'highpass',
        from: 7000,
        to: 7000,
        q: 0.7,
        duration: 0.03,
        volume: 0.2,
        ...common,
      });
    }
  }
}
