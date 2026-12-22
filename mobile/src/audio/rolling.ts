import { clamp } from '@void-roll/level-generator';
import type { Biome } from '@void-roll/level-generator';
import type { Synth } from './synth';

export interface RollingState {
  speed: number;
  distance: number;
  airborne: boolean;
  touchingRail: boolean;
  biome: Biome;
  /** From 0 to 1: how close a boulder is. */
  boulder: number;
}

/** The ground of every location sounds different. */
const TONE = [1, 0.8, 1.5, 1.3, 1.1, 0.65, 0.75, 0.5] as const;

/** Loops that follow the ball: rumble, wind, hum, scraping and boulders. */
export class RollingSound {
  private readonly body;
  private readonly wind;
  private readonly grind;
  private readonly rock;
  private readonly hum;
  private readonly humVolume;
  private silent = true;

  constructor(private readonly synth: Synth) {
    this.body = synth.loop('lowpass', 200, 0.8);
    this.wind = synth.loop('bandpass', 700, 0.7);
    this.grind = synth.loop('bandpass', 2300, 3);
    this.rock = synth.loop('lowpass', 130, 2);
    this.hum = synth.context.createOscillator();
    this.hum.type = 'triangle';
    this.humVolume = synth.gain(0, synth.rolling);
    this.hum.connect(this.humVolume);
    this.hum.start();
  }

  update({ speed, distance, airborne, touchingRail, biome, boulder }: RollingState): void {
    const { synth } = this;
    const v = clamp(speed / 22, 0, 1.2);
    const ground = airborne ? 0 : 1;
    this.silent = false;
    synth.slide(this.body.volume, ground * v * (0.42 + 0.2 * Math.sin(distance * 1.33)), 0.02);
    synth.slide(this.body.frequency, (140 + 520 * v) * TONE[biome], 0.06);
    synth.slide(this.wind.volume, v * v * (airborne ? 0.34 : 0.15), 0.08);
    synth.slide(this.wind.frequency, 420 + 1100 * v, 0.1);
    synth.slide(this.hum.frequency, 38 + 58 * v, 0.06);
    synth.slide(this.humVolume.gain, ground * v * 0.3, 0.04);
    synth.slide(this.grind.volume, touchingRail ? 1.1 : 0, 0.02);
    synth.slide(this.rock.volume, boulder * 2.6, 0.08);
  }

  /** A click for every row of tiles. */
  tile(volume: number): void {
    this.synth.hiss({
      filter: 'bandpass',
      from: 1100 + 900 * volume,
      to: 700,
      q: 1.2,
      duration: 0.028,
      volume: 0.75 * volume,
      output: this.synth.rolling,
    });
  }

  silence(): void {
    if (this.silent) return;
    this.silent = true;
    const volumes = [this.body, this.wind, this.grind, this.rock].map((l) => l.volume);
    for (const volume of [...volumes, this.humVolume.gain]) this.synth.slide(volume, 0, 0.03);
  }
}
