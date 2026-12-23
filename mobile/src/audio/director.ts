import { clamp, isPit, ObstacleType } from '@void-roll/level-generator';
import type { Biome, Obstacle, Simulation, Tune } from '@void-roll/level-generator';
import { AudioContext, AudioManager } from 'react-native-audio-api';
import { useProfile } from '../state/profile';
import { playEffect } from './effects';
import type { EffectName, EffectOptions } from './effects';
import { Music } from './music';
import { RollingSound } from './rolling';
import { Synth } from './synth';

const HEARING_DISTANCE = 34;
const TRIAL_MS = 9000;

export interface SoundScene {
  sim: Simulation;
  /** The menu with the demo behind it, or a run that goes on. */
  place: 'menu' | 'run' | 'silent';
  /** The tune of a path, if it has its own. */
  tune: Tune | null;
  countingDown: boolean;
}

interface Heard {
  airborne: boolean;
  rail: boolean;
  tile: number;
  obstacle: number;
}

/** Listens to the simulation and turns its changes into sound. */
class SoundDirector {
  private synth: Synth | null = null;
  private music: Music | null = null;
  private rolling: RollingSound | null = null;
  private heard: Heard = { airborne: false, rail: false, tile: 0, obstacle: 0 };
  /** Trapdoors and risers that were open or up the last time. */
  private readonly raised = new WeakMap<Obstacle, boolean>();
  private trial: { until: number; tune: Tune | null } = { until: 0, tune: null };

  /** Creates the sound engine. The player's own music keeps playing. */
  start(): void {
    if (this.synth) return;
    try {
      AudioManager.setSystemOptions({
        ios: { category: 'ambient', options: ['mixWithOthers'] },
      });
      this.synth = new Synth(new AudioContext());
      this.music = new Music(this.synth);
      this.rolling = new RollingSound(this.synth);
    } catch (error) {
      console.warn('Sound is not available', error);
      this.synth = null;
    }
  }

  suspend(): void {
    this.synth?.context.suspend().catch(() => undefined);
  }

  resume(): void {
    this.synth?.context.resume().catch(() => undefined);
  }

  play(name: EffectName, options?: EffectOptions): void {
    if (this.synth && useProfile.getState().effects) playEffect(this.synth, name, options);
  }

  /** Plays a tune for a few seconds the way it sounds in a run. */
  tryTune(tune: Tune | null): void {
    this.music?.stop();
    this.trial = { until: Date.now() + TRIAL_MS, tune };
  }

  stopTrial(): void {
    this.trial.until = 0;
  }

  newRun(): void {
    this.heard = { airborne: false, rail: false, tile: 0, obstacle: 0 };
  }

  /** The obstacles were replaced, so counting the passed ones starts again. */
  newRoad(): void {
    this.heard.obstacle = 0;
  }

  /** The loops hold their last volume until somebody turns them down. */
  quiet(): void {
    this.rolling?.silence();
    this.music?.stop();
  }

  update(scene: SoundScene): void {
    const { music, rolling } = this;
    if (!music || !rolling) return;
    const { sim, place, countingDown } = scene;
    const biome = sim.track.biomes[sim.track.biomeIndexAt(sim.distance)]?.biome ?? 0;
    this.updateMusic(music, scene, biome);
    if (place !== 'run' || countingDown || !useProfile.getState().effects) {
      rolling.silence();
      return;
    }
    this.hearBall(rolling, sim);
    this.hearPassed(sim);
    const boulder = this.hearAhead(sim);
    const { speed, distance, airborne, touchingRail } = sim;
    rolling.update({ speed, distance, airborne, touchingRail, biome, boulder });
  }

  private updateMusic(music: Music, { sim, place, tune }: SoundScene, biome: Biome): void {
    const profile = useProfile.getState();
    if (!profile.music || place === 'silent') {
      music.stop();
      return;
    }
    if (place === 'menu' && Date.now() < this.trial.until) {
      const trialTune = this.trial.tune ?? profile.tune;
      music.update({ running: true, biome, speed: 14, power: 0.9, tune: trialTune });
      return;
    }
    const running = place === 'run';
    music.update({
      running,
      biome,
      speed: sim.speed,
      power: running ? sim.flow : 0,
      tune: (running ? tune : null) ?? profile.tune,
    });
  }

  private hearBall(rolling: RollingSound, sim: Simulation): void {
    const { heard } = this;
    if (sim.airborne && !heard.airborne) this.play('jump');
    if (!sim.airborne && heard.airborne) this.play('land');
    if (sim.touchingRail && !heard.rail) this.play('rail');
    const tile = Math.floor(sim.distance / 3);
    if (tile !== heard.tile && !sim.airborne) rolling.tile(Math.min(1, sim.speed / 18));
    heard.airborne = sim.airborne;
    heard.rail = sim.touchingRail;
    heard.tile = tile;
  }

  /** Whoosh of what was just left behind. */
  private hearPassed(sim: Simulation): void {
    const { obstacles } = sim.track;
    const { heard } = this;
    while (heard.obstacle < obstacles.length) {
      const o = obstacles[heard.obstacle]!;
      if (o.z + o.length >= sim.distance) break;
      heard.obstacle++;
      if (isPit(o) || (o.type === ObstacleType.Riser && o.liveHeight <= 0.5)) continue;
      const center = (Math.max(-4, o.liveLeft) + Math.min(4, o.liveRight)) / 2;
      const beam = o.type === ObstacleType.Beam;
      const volume = sim.airborne ? 0.5 : 1;
      const pan = o.full || beam ? 0 : clamp(center - sim.x, -4, 4) / 4;
      this.play('pass', { pan, value: beam ? 0.6 : volume });
    }
  }

  /** Clacks of moving obstacles. Returns how close the nearest boulder is. */
  private hearAhead(sim: Simulation): number {
    const { obstacles } = sim.track;
    let boulder = 0;
    for (let i = this.heard.obstacle; i < obstacles.length; i++) {
      const o = obstacles[i]!;
      if (o.z >= sim.distance + HEARING_DISTANCE) break;
      const closeness = clamp(1 - (o.liveZ - sim.distance) / HEARING_DISTANCE, 0, 1);
      if (o.type === ObstacleType.Boulder && o.z - sim.distance < o.room / 0.8) {
        boulder = Math.max(boulder, closeness ** 2);
      }
      const trapdoor = o.type === ObstacleType.Trapdoor;
      if (!trapdoor && o.type !== ObstacleType.Riser) continue;
      const raised = trapdoor ? o.liveRight > 2 : o.liveHeight > 0.66;
      const before = this.raised.get(o);
      if (before !== undefined && before !== raised && closeness > 0.1) {
        this.play(trapdoor ? 'clack' : 'pump', { value: closeness ** 2 });
      }
      this.raised.set(o, raised);
    }
    return boulder;
  }
}

export const sound = new SoundDirector();
