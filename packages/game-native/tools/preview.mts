// Renders game frames to PNG files without a phone: npm run preview -- <directory> <theme>
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { createCanvas, GlobalFonts } from '@napi-rs/canvas';
import { autopilot, BIOME_NAMES, Simulation, Track } from '@void-roll/level-generator';
import type { Biome } from '@void-roll/level-generator';
import { brightnessGlyphs, CELL_ASPECT, DRAWN_GLYPH_FLAG, GLYPHS } from '../src/glyphs';
import { DEFAULT_SKIN, toRgb, BALL_COLORS, DANGER_COLORS } from '../../../mobile/src/theme/palette';
import { createScenePalette } from '../../../mobile/src/theme/scenePalette';
import { SceneWriter } from '../src/scene';
import type { SceneView } from '../src/scene';
import { buildRenderer, renderFrames, sceneChunk } from './host';

// The pixels of a real phone, or the characters look coarser than they are.
const WIDTH = 1179;
const HEIGHT = 2556;
const COLUMNS = 124;
// The second argument is the theme: locations or classic.
const theme = process.argv[3] === 'classic' ? 'classic' : 'locations';
const palette = createScenePalette({ ...DEFAULT_SKIN, theme });
const danger = toRgb(DANGER_COLORS.orange).map((value) => value * 255);
const ball = toRgb(BALL_COLORS.blue).map((value) => value * 255);
const directory = process.argv[2] ?? 'build/preview';
mkdirSync(directory, { recursive: true });

const fonts = join(import.meta.dirname, '../../../mobile/assets/fonts');
GlobalFonts.registerFromPath(join(fonts, 'JetBrainsMono-ExtraBold.ttf'), 'Mono');
const cw = Math.round(WIDTH / COLUMNS);
const ch = Math.round(cw * CELL_ASPECT);
const atlas = createCanvas(cw * GLYPHS.length, ch);
const pen = atlas.getContext('2d');
pen.font = `${Math.round(cw * 1.62)}px Mono`;
pen.textAlign = 'center';
pen.textBaseline = 'middle';
pen.fillStyle = '#fff';
Array.from(GLYPHS).forEach((glyph, i) => {
  pen.save();
  pen.beginPath();
  pen.rect(i * cw, 0, cw, ch);
  pen.clip();
  pen.fillText(glyph, (i + 0.5) * cw, ch * 0.53);
  pen.restore();
});
const ink = pen.getImageData(0, 0, atlas.width, ch).data;
const inkAt = (glyph: number, x: number, y: number): number =>
  ink[(y * atlas.width + glyph * cw + x) * 4 + 3]! / 255;
const coverage = Array.from(GLYPHS, (_, g) => {
  let sum = 0;
  for (let y = 0; y < ch; y++) for (let x = 0; x < cw; x++) sum += inkAt(g, x, y);
  return sum / (cw * ch);
});
const shades = brightnessGlyphs(coverage);
const size = {
  columns: Math.ceil(WIDTH / cw),
  rows: Math.ceil(HEIGHT / ch),
  cellWidth: cw,
  cellHeight: ch,
};
const program = buildRenderer('preview', ['-O2']);

function savePng(name: string, chunks: Float64Array[]): void {
  const { grid, status } = renderFrames(program, { size, shades, chunks });
  if (status !== 0) throw new Error(`Renderer failed: ${status}`);
  const canvas = createCanvas(WIDTH, HEIGHT);
  const context = canvas.getContext('2d');
  const image = context.createImageData(WIDTH, HEIGHT);
  for (let y = 0; y < HEIGHT; y++) {
    for (let x = 0; x < WIDTH; x++) {
      const i = (Math.floor(y / ch) * size.columns + Math.floor(x / cw)) * 4;
      const light = grid[i + 1]! / 255;
      const tint = grid[i + 2]!;
      const alpha = inkAt(grid[i]! & ~DRAWN_GLYPH_FLAG, x % cw, y % ch);
      const other = tint < 128 ? danger : ball;
      const share = tint < 128 ? tint / 127 : (tint - 128) / 127;
      const p = (y * WIDTH + x) * 4;
      const ink = grid[i + 3]! * 4;
      const fill = ink + palette.width * 4;
      // The same as in mobile/src/render/gridSource.ts, for a ball that rolls slowly.
      const relief = palette.pixels[ink + 3]! / 255;
      const glow = (light * palette.pixels[fill + 3]!) / 255;
      const strength = (0.04 + 0.2 * light) * (1 - relief) + (0.2 + 0.8 * light) * relief;
      const cover = glow + (1 - glow) * alpha * strength;
      for (let k = 0; k < 3; k++) {
        const color = palette.pixels[ink + k]! * (1 - share) + other[k]! * share;
        image.data[p + k] = color * cover + palette.pixels[fill + k]! * (1 - cover);
      }
      image.data[p + 3] = 255;
    }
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
