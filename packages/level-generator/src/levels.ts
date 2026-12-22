import { autopilot } from './autopilot';
import { clamp } from './math';
import { Simulation } from './simulation';
import { Track } from './track';
import { Biome, Pattern, PATTERN_COUNT } from './types';
import type { LevelTrackOptions } from './types';

export const LEVEL_COUNT = 50;
export const LEVELS_PER_WORLD = 10;
export const MAX_STARS = LEVEL_COUNT * 3;
/** Five locations, ten levels each. */
export const WORLDS = [Biome.Forest, Biome.Canyon, Biome.City, Biome.Ocean, Biome.Void] as const;

/** What the level where a pattern first appears teaches. Level 4 introduces open edges. */
export const LESSONS: Readonly<Record<number, Pattern | null>> = {
  1: Pattern.SideWall,
  2: Pattern.EdgePit,
  3: Pattern.CenterWall,
  4: null,
  5: Pattern.FullWall,
  6: Pattern.Chasm,
  7: Pattern.Gate,
  8: Pattern.Slalom,
  9: Pattern.NarrowBridge,
  11: Pattern.LowBeam,
  14: Pattern.SlidingWall,
  21: Pattern.Riser,
  24: Pattern.Trapdoor,
  31: Pattern.Boulder,
  35: Pattern.TwinBoulders,
  41: Pattern.MovingGate,
};

/** What the third star asks for. */
export type StarTask = 'rail' | 'speed' | 'both';
const TASKS: readonly StarTask[] = [
  'both',
  'rail',
  'rail',
  'rail',
  'speed',
  'speed',
  'speed',
  'both',
  'both',
  'both',
];

export interface Level {
  number: number;
  world: number;
  track: LevelTrackOptions;
  task: StarTask;
  /** Average speed for the third star, km/h. */
  speedGoal: number;
  length: number;
  averageSpeed: number;
  climb: number;
  descent: number;
  /** The autopilot took all three stars here. */
  proven: boolean;
}

const progressOf = (level: number): number => (level - 1) / (LEVEL_COUNT - 1);
export const levelFall = (level: number): number => 0.03 + 0.17 * progressOf(level);
export const levelObstacles = (level: number): number => Math.round(7 + 0.9 * (level - 1));
export const levelSparks = (level: number): number =>
  3 + Math.floor((level - 1) / LEVELS_PER_WORLD);
export const worldOf = (level: number): number => Math.floor((level - 1) / LEVELS_PER_WORLD);

function patternWeights(level: number): number[] {
  const weights = new Array<number>(PATTERN_COUNT).fill(0);
  for (const [key, pattern] of Object.entries(LESSONS)) {
    const age = level - Number(key);
    if (pattern === null || age < 0) continue;
    if (age === 0) weights[pattern] = 6;
    else weights[pattern] = age < 3 ? 2.2 : 1.2;
  }
  return weights;
}

function railShare(level: number): number | undefined {
  if (level === 4) return 0.4;
  return worldOf(level) === 4 ? 0.06 : undefined;
}

export function levelTrackOptions(level: number, seed: string): LevelTrackOptions {
  const progress = progressOf(level);
  return {
    mode: 'level',
    seed,
    speed: 9.5 + 6.5 * progress,
    fall: levelFall(level),
    difficulty: 0.9 * progress,
    obstacleCount: levelObstacles(level),
    sparkCount: levelSparks(level),
    weights: patternWeights(level),
    biome: WORLDS[worldOf(level)]!,
    railsEverywhere: level < 4,
    railShare: railShare(level),
  };
}

/** Drives the whole track without a player. */
export function race(options: LevelTrackOptions, throttle: number): Simulation {
  const sim = new Simulation(new Track(options));
  while (!sim.over) sim.step(autopilot(sim, true), throttle);
  return sim;
}

export const averageSpeedKmh = (sim: Pick<Simulation, 'distance' | 'time'>): number =>
  (sim.distance / Math.max(0.1, sim.time)) * 3.6;

function climbAndDescent(track: Track, to = track.length): { climb: number; descent: number } {
  const { height } = track.road;
  let climb = 0;
  let descent = 0;
  for (let i = 1; i < Math.min(to, height.length); i++) {
    const step = height[i]! - height[i - 1]!;
    if (step > 0) climb += step;
    else descent -= step;
  }
  return { climb: Math.round(climb), descent: Math.round(descent) };
}
export { climbAndDescent };

const ATTEMPTS = 40;

/**
 * Generates a new map for the level. The autopilot drives it twice, calmly and fast,
 * and a map where the three stars are not possible is thrown away.
 */
export function generateLevel(level: number, nextSeed: () => string): Level {
  const number = clamp(Math.round(level), 1, LEVEL_COUNT);
  const task = TASKS[number % LEVELS_PER_WORLD]!;
  let fallback: Level | null = null;
  for (let attempt = 0; attempt < ATTEMPTS || !fallback; attempt++) {
    const track = levelTrackOptions(number, `lv:${number}:${nextSeed()}`);
    const calm = race(track, 0);
    if (!calm.finished) continue;
    const average = averageSpeedKmh(calm);
    const speedGoal = Math.round(average * (1.02 + 0.05 * progressOf(number)));
    const fast = race(track, 0.65);
    const proven =
      fast.finished &&
      fast.sparksTaken === track.sparkCount &&
      !fast.railTouches &&
      averageSpeedKmh(fast) >= speedGoal + 0.5;
    const result: Level = {
      number,
      world: worldOf(number),
      track,
      task,
      speedGoal,
      length: calm.track.length,
      averageSpeed: Math.round(average),
      ...climbAndDescent(calm.track),
      proven,
    };
    if (proven) return result;
    fallback ??= result;
  }
  return fallback;
}

/** Which of the three stars were earned: finish, all sparks, the task. */
export function rateRun(
  level: Pick<Level, 'task' | 'speedGoal' | 'track'>,
  sim: Pick<Simulation, 'finished' | 'sparksTaken' | 'railTouches' | 'distance' | 'time'>,
): [boolean, boolean, boolean] {
  const { finished } = sim;
  const fast = averageSpeedKmh(sim) >= level.speedGoal;
  const clean = sim.railTouches === 0;
  const taskDone = (level.task === 'speed' || clean) && (level.task === 'rail' || fast);
  return [finished, finished && sim.sparksTaken === level.track.sparkCount, finished && taskDone];
}
