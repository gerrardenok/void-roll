import { describe, expect, it } from 'vitest';
import {
  generateLevel,
  LESSONS,
  LEVEL_COUNT,
  levelObstacles,
  levelSparks,
  levelTrackOptions,
  race,
  rateRun,
  WORLDS,
} from '../src';

const seeds = (prefix: string): (() => string) => {
  let i = 0;
  return () => `${prefix}:${i++}`;
};
const numbers = Array.from({ length: LEVEL_COUNT }, (_, i) => i + 1);

describe('levels', () => {
  it.each(numbers)('level %i can be passed with three stars', (n) => {
    const level = generateLevel(n, seeds('test'));
    expect(level.proven).toBe(true);
    const sim = race(level.track, 0.65);
    expect(rateRun(level, sim)).toEqual([true, true, true]);
    expect(sim.track.sparks).toHaveLength(levelSparks(n));
    // Early stages are nearly flat, later ones clearly go down.
    if (n > 25) expect(level.descent).toBeGreaterThan(level.climb);
  });

  it('gets harder: more speed, slope and obstacles', () => {
    for (const n of numbers.slice(1)) {
      const now = levelTrackOptions(n, 's');
      const before = levelTrackOptions(n - 1, 's');
      expect(now.speed).toBeGreaterThan(before.speed);
      expect(now.fall).toBeGreaterThan(before.fall);
      expect(levelObstacles(n)).toBeGreaterThanOrEqual(levelObstacles(n - 1));
    }
  });

  it('shows a new obstacle in its own level and never earlier', () => {
    for (const [key, pattern] of Object.entries(LESSONS)) {
      if (pattern === null) continue;
      const n = Number(key);
      expect(levelTrackOptions(n, 's').weights[pattern]).toBeGreaterThan(0);
      if (n > 1) expect(levelTrackOptions(n - 1, 's').weights[pattern]).toBe(0);
    }
  });

  it('stays in the location of its world', () => {
    expect(generateLevel(1, seeds('w')).track.biome).toBe(WORLDS[0]);
    expect(generateLevel(50, seeds('w')).track.biome).toBe(WORLDS[4]);
  });

  it('makes a new map every time', () => {
    const a = generateLevel(12, seeds('a'));
    const b = generateLevel(12, seeds('b'));
    expect(a.track.seed).not.toBe(b.track.seed);
    expect(a.averageSpeed === b.averageSpeed && a.length === b.length).toBe(false);
  });

  it('gives no stars for an unfinished run', () => {
    const level = generateLevel(5, seeds('r'));
    const run = { finished: false, sparksTaken: 3, railTouches: 0, distance: 900, time: 10 };
    expect(rateRun(level, run)).toEqual([false, false, false]);
  });
});
