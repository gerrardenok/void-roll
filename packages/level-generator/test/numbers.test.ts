import { describe, expect, it } from 'vitest';
import { createRandom, hashPair, hashString } from '../src/random';
import { buildElevation } from '../src/roadLine';
import { Track } from '../src';

// Players of one day must get one track, so another number here splits the leaderboard.
describe('numbers that never change', () => {
  it('hashes and random values', () => {
    expect(hashString('day:2026-01-01')).toMatchInlineSnapshot(`1012016099`);
    expect([hashPair(0, 0), hashPair(3, -7), hashPair(1e6, 2)]).toMatchInlineSnapshot(`
      [
        0,
        0.23247351101599634,
        0.47750475630164146,
      ]
    `);
    const random = createRandom(42);
    expect([random(), random(), random()]).toMatchInlineSnapshot(`
      [
        0.6011037519201636,
        0.44829055899754167,
        0.8524657934904099,
      ]
    `);
  });

  it('the track of a day', () => {
    const track = new Track({ mode: 'free', seed: 'day:2026-01-01' });
    track.ensure(3000);
    const sum = (values: number[]): number =>
      Number(
        values
          .slice(0, 3000)
          .reduce((a, b) => a + b, 0)
          .toFixed(3),
      );
    expect({
      height: sum(track.road.height),
      heading: sum(track.road.heading),
      biomes: track.biomes.slice(0, 4).map((b) => b.biome),
      obstacles: track.obstacles
        .slice(0, 5)
        .map((o) => [o.type, Math.round(o.z), Number(o.left.toFixed(2))]),
    }).toMatchInlineSnapshot(`
      {
        "biomes": [
          6,
          5,
          2,
          7,
        ],
        "heading": 1277.537,
        "height": 1516.985,
        "obstacles": [
          [
            1,
            42,
            -4,
          ],
          [
            1,
            64,
            -4,
          ],
          [
            0,
            87,
            -4,
          ],
          [
            1,
            109,
            -0.54,
          ],
          [
            0,
            132,
            -4,
          ],
        ],
      }
    `);
  });
});

describe('heights of a drawn road', () => {
  it('keep their own hills, but never steeper than the ball can climb', () => {
    const drawn = Array.from({ length: 300 }, (_, i) => 100 * Math.sin(i / 60));
    const heights = buildElevation(drawn, createRandom(1));
    expect(heights[0]).toBeCloseTo(0);
    expect(Math.max(...heights) - Math.min(...heights)).toBeLessThanOrEqual(34.01);
    for (let i = 10; i < heights.length; i++) {
      expect(Math.abs(heights[i]! - heights[i - 10]!)).toBeLessThanOrEqual(2.001);
    }
    // The tops stay where they were drawn.
    expect(Math.abs(heights.indexOf(Math.max(...heights)) - 60 * (Math.PI / 2))).toBeLessThan(5);
  });

  it('get gentle hills when the line is flat', () => {
    const heights = buildElevation(new Array<number>(600).fill(5), createRandom(1));
    expect(Math.max(...heights) - Math.min(...heights)).toBeGreaterThan(3);
  });
});
