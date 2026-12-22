import { describe, expect, it } from 'vitest';
import { autopilot, Biome, ObstacleType, Simulation, Track } from '../src';
import type { Point, TrackOptions } from '../src';

const free = (seed: string): Track => new Track({ mode: 'free', seed });

function snapshot(track: Track, metres: number): unknown {
  track.ensure(metres);
  return {
    height: track.road.height.slice(0, metres),
    curvature: track.road.curvature.slice(0, metres),
    obstacles: track.obstacles.map((o) => [o.type, o.left, o.right, o.z]),
  };
}

describe('endless track', () => {
  it('is the same for the same seed and different for another one', () => {
    expect(snapshot(free('day:2026-01-01'), 1500)).toEqual(snapshot(free('day:2026-01-01'), 1500));
    expect(snapshot(free('day:2026-01-01'), 600)).not.toEqual(
      snapshot(free('day:2026-01-02'), 600),
    );
  });

  it('does not depend on how the road was requested', () => {
    const small = free('steps');
    for (let z = 400; z <= 3000; z += 7) small.ensure(z);
    const heading = small.road.heading.slice(0, 2900);
    const big = free('steps');
    big.ensure(3000);
    expect(big.road.heading.slice(0, 2900)).toEqual(heading);
  });

  it('keeps every per-metre array the same length and finite', () => {
    const track = free('arrays');
    track.ensure(5000);
    const { road, rails } = track;
    const lengths = [...Object.values(road), rails].map((a) => a.length);
    expect(new Set(lengths).size).toBe(1);
    for (const values of Object.values(road)) expect(values.every(Number.isFinite)).toBe(true);
  });

  it('visits all eight locations before repeating and never opens with the Void', () => {
    for (let i = 0; i < 40; i++) {
      const track = free(`bag:${i}`);
      track.ensure(4000);
      const first = track.biomes.slice(0, 8).map((b) => b.biome);
      expect(new Set(first).size).toBe(8);
      expect(first.slice(0, 3)).not.toContain(Biome.Void);
      track.biomes.slice(1).forEach((b, k) => expect(b.biome).not.toBe(track.biomes[k]!.biome));
    }
  });

  it('starts with rails and an empty stretch', () => {
    const track = free('calm');
    expect(track.rails.slice(0, 260).every(Boolean)).toBe(true);
    expect(track.obstacles[0]!.z).toBeGreaterThanOrEqual(42);
  });

  it('keeps obstacles in order and shows every kind sooner or later', () => {
    const track = free('kinds');
    track.ensure(6000);
    expect(new Set(track.obstacles.map((o) => o.type)).size).toBe(7);
    let previous = 0;
    for (const o of track.obstacles.filter((q) => q.type === ObstacleType.Wall)) {
      expect(o.z).toBeGreaterThanOrEqual(previous);
      previous = o.z;
    }
  });
});

const circle = (turns: number): Point[] =>
  Array.from({ length: 200 }, (_, i): Point => {
    const a = (i / 199) * turns * 2 * Math.PI;
    return [Math.sin(a), Math.cos(a), 0];
  });

const path = (points: Point[], length: number, biomes: Biome[] = []): TrackOptions => ({
  mode: 'path',
  seed: 'path',
  shape: { points, length },
  biomes,
});

describe('track from a drawing', () => {
  it('follows a straight line', () => {
    const track = new Track(
      path(
        [
          [0, 0, 0],
          [1, 0, 0],
        ],
        500,
      ),
    );
    const end = track.length - 1;
    expect(track.road.x[end]! - track.road.x[40]!).toBeGreaterThan(400);
    expect(Math.abs(track.road.y[end]! - track.road.y[40]!)).toBeLessThan(20);
  });

  it('lifts the road onto a bridge where it crosses itself', () => {
    const track = new Track(path(circle(1.6), 1600));
    track.ensure(track.length);
    expect(track.crossings.length).toBeGreaterThan(0);
    for (const { index } of track.crossings) {
      if (index > track.length) continue;
      const gap = Math.abs(track.road.height[index]! - track.road.height[track.crossedAt(index)]!);
      expect(gap).toBeGreaterThan(6);
    }
    expect(track.crossings.some(({ index }) => track.decksAt(index + 30).length > 0)).toBe(true);
  });

  it('spreads the chosen sceneries over the whole road and ends with a finish', () => {
    const track = new Track(path(circle(0.5), 900, [Biome.City, Biome.Ocean, Biome.Void]));
    track.ensure(track.length);
    expect(new Set(track.biomes.slice(0, 3).map((b) => b.biome))).toEqual(
      new Set([Biome.City, Biome.Ocean, Biome.Void]),
    );
    expect(track.gates.map((g) => g.kind)).toEqual(['quarter', 'half', 'lastQuarter', 'finish']);
  });

  it('can be finished by the autopilot in most cases', () => {
    let finished = 0;
    for (let i = 0; i < 10; i++) {
      const options = { ...path(circle(0.4 + i / 10), 700 + i * 60), seed: `p${i}` };
      const sim = new Simulation(new Track(options));
      while (!sim.over) sim.step(autopilot(sim));
      if (sim.finished) finished++;
    }
    expect(finished).toBeGreaterThanOrEqual(5);
  });
});

describe('tutorial track', () => {
  it('has rails everywhere and no obstacles', () => {
    const track = new Track({ mode: 'tutorial', seed: 't', speed: 9, biome: Biome.Canyon });
    track.ensure(2000);
    expect(track.obstacles).toHaveLength(0);
    expect(track.rails.every(Boolean)).toBe(true);
  });
});
