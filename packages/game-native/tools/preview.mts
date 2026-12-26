// Renders game frames to PNG files without a phone: npm run preview -- <directory> <theme>
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { autopilot, BIOME_NAMES, Simulation, Track } from '@void-roll/level-generator';
import type { Biome } from '@void-roll/level-generator';
import { SceneWriter } from '../src/scene';
import type { SceneView } from '../src/scene';
import { buildRenderer, renderFrames, sceneChunk } from './host';
import { createDrawing } from './picture';

// The pixels of a real phone, or the characters look coarser than they are.
const WIDTH = 1179;
const HEIGHT = 2556;
// The second argument is the theme: locations or classic.
const theme = process.argv[3] === 'classic' ? 'classic' : 'locations';
const directory = process.argv[2] ?? 'build/preview';
mkdirSync(directory, { recursive: true });

const drawing = createDrawing(WIDTH, HEIGHT, theme);
const program = buildRenderer('preview', ['-O2']);

function savePng(name: string, chunks: Float64Array[]): void {
  const { grid, detail, status } = renderFrames(program, { ...drawing, chunks });
  if (status !== 0) throw new Error(`Renderer failed: ${status}`);
  // As if the ball rolled slowly.
  const canvas = drawing.draw(grid, detail, 0);
  writeFileSync(join(directory, `${name}.png`), canvas.toBuffer('image/png'));
}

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
const writer = new SceneWriter();
BIOME_NAMES.forEach((name, biome) => {
  const shape = {
    points: [
      [0, 0, 0],
      [1, 0.2, 0],
      [1.4, 1, 0],
      [0.4, 0.5, 0],
      [0.5, -0.6, 0],
    ] as const,
    length: 1100,
  };
  const options = { mode: 'path', seed: `p${biome}`, shape, biomes: [biome as Biome] } as const;
  const sim = new Simulation(new Track(options));
  const chunks: Float64Array[] = [];
  for (let i = 0; i < 2100 && !sim.over; i++) {
    sim.step(autopilot(sim));
    if (i % 2 === 0) {
      writer.writeGame({ ...view, time: i / 120, ballPattern: biome }, sim);
      chunks.push(sceneChunk(writer.buffer, writer.length));
    }
  }
  const start = performance.now();
  savePng(name.toLowerCase(), chunks);
  console.log(
    name,
    ((performance.now() - start) / chunks.length).toFixed(2),
    'ms per frame, with input',
  );
});
writer.writeLoading({ ...view, deltaTime: 0.3 }, 0.6);
savePng('loading', [sceneChunk(writer.buffer, writer.length)]);
