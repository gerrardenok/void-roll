// Draws the 3D scene to PNG files on a Mac: npm run preview:gpu -- <directory>
// With SOAK=<frames> it looks for leaks instead and fails when memory or objects pile up.
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { createCanvas, GlobalFonts } from '@napi-rs/canvas';
import { autopilot, BIOME_NAMES, Simulation, Track } from '@void-roll/level-generator';
import type { Biome } from '@void-roll/level-generator';
import { ATLAS_SIZES } from '../../../mobile/src/render/gridLook';
import { DEFAULT_SKIN } from '../../../mobile/src/theme/palette';
import { createSceneLook } from '../../../mobile/src/theme/sceneLook';
import { brightnessGlyphs, CELL_ASPECT, GLYPHS } from '../src/glyphs';
import { SceneWriter } from '../src/scene';
import type { SceneView } from '../src/scene';
import { sceneChunk } from './host';

const WIDTH = 1179;
const HEIGHT = 2556;
const COLUMNS = 124;
/** Draws everything as at the New Year. */
const HOLIDAY = Boolean(process.env.HOLIDAY);
const root = join(import.meta.dirname, '..');
const directory = process.argv[2] ?? 'build/preview-gpu';
mkdirSync(directory, { recursive: true });
mkdirSync(join(root, 'build/host'), { recursive: true });
const program = join(root, 'build/host/gpu');
const sources = ['AsciiRenderer', 'Ball', 'BallPattern', 'Particles', 'Sky', 'Surfaces', 'World']
  .map((name) => `cpp/${name}.cpp`)
  .concat(
    'cpp/gpu/FrameBuilder.cpp',
    'cpp/gpu/Scenery.cpp',
    'cpp/gpu/SceneRenderer.cpp',
    'tools/gpu_cli.mm',
  );
const frameworks = ['Metal', 'QuartzCore', 'Foundation'].flatMap((name) => ['-framework', name]);
execFileSync(
  // eslint-disable-next-line sonarjs/no-os-command-from-path -- a developer tool, not a service
  'c++',
  ['-std=c++20', '-O2', '-DSOKOL_METAL', '-fobjc-arc', '-o', program, ...sources, ...frameworks],
  { cwd: root, stdio: 'inherit' },
);

GlobalFonts.registerFromPath(
  join(root, '../../mobile/assets/fonts/JetBrainsMono-ExtraBold.ttf'),
  'Mono',
);

/** The same atlas as in mobile/src/render/glyphAtlas.ts. */
function drawAtlas(cw: number, ch: number) {
  const largest = Math.max(...ATLAS_SIZES.map(({ scale }) => scale));
  const height = Math.ceil(ch * Math.max(...ATLAS_SIZES.map(({ scale, top }) => top + scale)));
  const canvas = createCanvas(cw * GLYPHS.length * largest, height);
  const pen = canvas.getContext('2d');
  pen.textAlign = 'center';
  pen.textBaseline = 'middle';
  pen.fillStyle = '#fff';
  for (const { scale, top } of ATLAS_SIZES) {
    const w = cw * scale;
    const h = ch * scale;
    pen.font = `${Math.round(w * 1.62)}px Mono`;
    Array.from(GLYPHS).forEach((glyph, i) => {
      pen.save();
      pen.beginPath();
      pen.rect(i * w, ch * top, w, h);
      pen.clip();
      pen.fillText(glyph, (i + 0.5) * w, ch * top + h * 0.53);
      pen.restore();
    });
  }
  const { data } = pen.getImageData(0, 0, canvas.width, height);
  const pixels = Uint8Array.from({ length: canvas.width * height }, (_, i) => data[i * 4 + 3]!);
  const coverage = Array.from(GLYPHS, (_, glyph) => {
    let sum = 0;
    for (let y = 0; y < ch; y++) {
      for (let x = 0; x < cw; x++) sum += pixels[y * canvas.width + glyph * cw + x]!;
    }
    return sum / (cw * ch * 255);
  });
  return { width: canvas.width, height, pixels, shades: brightnessGlyphs(coverage) };
}

const cw = Math.round(WIDTH / COLUMNS);
const ch = Math.round(cw * CELL_ASPECT);
const atlas = drawAtlas(cw, ch);
const bytes = (a: Float64Array | Float32Array): Uint8Array =>
  new Uint8Array(a.buffer, a.byteOffset, a.byteLength);

function savePng(name: string, chunks: Float64Array[]): void {
  const head = new Float64Array([WIDTH, HEIGHT, cw, ch, atlas.width, atlas.height]);
  const look = createSceneLook(DEFAULT_SKIN, HOLIDAY);
  const input = Buffer.concat([
    bytes(head),
    atlas.pixels,
    atlas.shades,
    bytes(look),
    ...chunks.map(bytes),
  ]);
  const result = spawnSync(program, { input, maxBuffer: 1e8 });
  if (result.status !== 0) throw new Error(`Failed: ${result.status} ${result.stderr.toString()}`);
  console.log(name, result.stderr.toString().trim());
  if (process.env.SOAK) return;
  const canvas = createCanvas(WIDTH, HEIGHT);
  const context = canvas.getContext('2d');
  const image = context.createImageData(WIDTH, HEIGHT);
  for (let i = 0; i < WIDTH * HEIGHT * 4; i += 4) {
    image.data[i] = result.stdout[i + 2]!;
    image.data[i + 1] = result.stdout[i + 1]!;
    image.data[i + 2] = result.stdout[i]!;
    image.data[i + 3] = 255;
  }
  context.putImageData(image, 0, 0);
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
  ballPattern: HOLIDAY ? 15 : 2,
  darkSecondColor: false,
  holiday: HOLIDAY,
};
const writer = new SceneWriter();
BIOME_NAMES.forEach((name, biome) => {
  if (process.env.ONLY && !process.env.ONLY.split(',').includes(name.toLowerCase())) return;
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
  // Two moments of every location.
  for (let i = 0; i < 2100 && !sim.over; i++) {
    sim.step(autopilot(sim));
    if (i % 2 === 0) {
      // The phone is held upright in the first half and leaned in the second.
      writer.writeGame({ ...view, time: i / 120, lean: i > 950 ? 0.2 : 0 }, sim);
      chunks.push(sceneChunk(writer.buffer, writer.length));
    }
    if (i === 900 && !process.env.SOAK) savePng(`${name.toLowerCase()}-1`, chunks);
  }
  savePng(`${name.toLowerCase()}-2`, chunks);
});
if (process.env.SOAK) process.exit();
writer.writeLoading({ ...view, deltaTime: 0.3 }, 0.6);
savePng('loading', [sceneChunk(writer.buffer, writer.length)]);
writer.writeGreeting({ ...view, time: 2 });
savePng('greeting', [sceneChunk(writer.buffer, writer.length)]);
