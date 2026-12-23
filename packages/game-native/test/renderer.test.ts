import { beforeAll, describe, expect, it } from 'vitest';
import {
  autopilot,
  Biome,
  createObstacle,
  ObstacleType,
  Simulation,
  Track,
} from '@void-roll/level-generator';
import type { Point } from '@void-roll/level-generator';
import { DRAWN_GLYPH_FLAG, GLYPHS } from '../src/glyphs';
import { Burst, SceneWriter } from '../src/scene';
import type { SceneView } from '../src/scene';
import { buildRenderer, burstChunk, renderFrames, sceneChunk } from '../tools/host';

const size = { columns: 80, rows: 100, cellWidth: 10, cellHeight: 17 };
const shades = Uint8Array.from({ length: 256 }, (_, i) => Math.floor((i / 256) * GLYPHS.length));
const view: SceneView = {
  time: 1,
  deltaTime: 1 / 60,
  firstPerson: false,
  running: true,
  reducedMotion: false,
  lean: 0,
  freeShare: 1,
  closeUp: false,
  ballPattern: 0,
  darkSecondColor: false,
};

let program = '';
beforeAll(() => {
  // Memory errors and undefined behaviour stop the program.
  const flags = [
    '-O1',
    '-g',
    '-fsanitize=address,undefined,float-cast-overflow',
    '-fno-sanitize-recover=all',
  ];
  program = buildRenderer('renderer-test', flags);
}, 120_000);

const tutorial = (biome: Biome): Simulation =>
  new Simulation(new Track({ mode: 'tutorial', seed: 'render', speed: 9, biome }));

function frameOf(sim: Simulation, changes: Partial<SceneView> = {}) {
  const writer = new SceneWriter();
  writer.writeGame({ ...view, ...changes }, sim);
  return sceneChunk(writer.buffer, writer.length);
}

function draw(...chunks: Float64Array[]): Uint8Array {
  const result = renderFrames(program, { size, shades, chunks });
  expect(result.errors).toBe('');
  expect(result.status).toBe(0);
  return result.grid;
}

const cells = (grid: Uint8Array) =>
  Array.from({ length: grid.length / 4 }, (_, i) => ({
    glyph: GLYPHS[grid[i * 4]! & ~DRAWN_GLYPH_FLAG]!,
    light: grid[i * 4 + 1]!,
    tint: grid[i * 4 + 2]!,
  }));
const isDanger = (tint: number): boolean => tint > 40 && tint < 128;
const isBall = (tint: number): boolean => tint > 128;

describe('ASCII renderer', () => {
  it('fills every cell and shows the ball', () => {
    const sim = tutorial(Biome.Canyon);
    const grid = draw(frameOf(sim));
    expect(grid.every((value, i) => i % 4 !== 1 || value > 0)).toBe(true);
    expect(cells(grid).filter((c) => isBall(c.tint)).length).toBeGreaterThan(100);
  });

  it('hides the ball in first person', () => {
    const grid = draw(frameOf(tutorial(Biome.Canyon), { firstPerson: true }));
    expect(cells(grid).some((c) => isBall(c.tint))).toBe(false);
  });

  it('paints obstacles in the danger color', () => {
    const sim = tutorial(Biome.Canyon);
    const before = cells(draw(frameOf(sim))).filter((c) => isDanger(c.tint)).length;
    const wall = { type: ObstacleType.Wall, left: -4, right: 4, z: 9 };
    sim.track.obstacles.push(createObstacle(wall));
    const after = cells(draw(frameOf(sim))).filter((c) => isDanger(c.tint)).length;
    expect(after).toBeGreaterThan(before + 100);
  });

  it.each(Object.entries(Biome))('draws %s safely along a real run', (_, biome) => {
    const points = Array.from({ length: 120 }, (_, i): Point => {
      const a = (i / 119) * 3 * Math.PI;
      return [Math.sin(a), Math.cos(a), 0];
    });
    const shape = { points, length: 1200 };
    const track = new Track({ mode: 'path', seed: `b${biome}`, shape, biomes: [biome] });
    const sim = new Simulation(track);
    const chunks: Float64Array[] = [];
    for (let i = 0; i < 6000 && !sim.over; i++) {
      sim.step(autopilot(sim));
      if (i % 200 === 0) chunks.push(frameOf(sim, { firstPerson: i % 400 === 0 }));
    }
    const bursts = Object.values(Burst).map((b) => burstChunk(b, 60));
    draw(...chunks, ...bursts, frameOf(sim));
  });

  it.each(Array.from({ length: 15 }, (_, i) => i))('draws ball pattern %i', (ballPattern) => {
    draw(frameOf(tutorial(Biome.Forest), { ballPattern, darkSecondColor: true, closeUp: true }));
  });

  it('draws the loading screen', () => {
    const writer = new SceneWriter();
    writer.writeLoading({ ...view, deltaTime: 0.2 }, 1);
    const grid = draw(sceneChunk(writer.buffer, writer.length));
    expect(cells(grid).some((c) => isDanger(c.tint))).toBe(true);
  });

  it('refuses a scene that is cut short', () => {
    const scene = frameOf(tutorial(Biome.City));
    const cut = scene.slice(0, scene.length - 5);
    cut[0] = cut.length - 1;
    expect(renderFrames(program, { size, shades, chunks: [cut] }).status).toBe(3);
  });
});
