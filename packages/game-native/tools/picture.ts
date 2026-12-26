import { join } from 'node:path';
import { createCanvas, GlobalFonts } from '@napi-rs/canvas';
import type { Canvas } from '@napi-rs/canvas';
import { BALL_COLORS, DANGER_COLORS, DEFAULT_SKIN, toRgb } from '../../../mobile/src/theme/palette';
import type { Theme } from '../../../mobile/src/theme/palette';
import { createScenePalette } from '../../../mobile/src/theme/scenePalette';
import { ATLAS_SIZES, GRID_LOOK } from '../../../mobile/src/render/gridLook';
import { brightnessGlyphs, CELL_ASPECT, DETAIL, DRAWN_GLYPH_FLAG, GLYPHS } from '../src/glyphs';
import type { GridSize } from './host';

const COLUMNS = 124;
const BALL = 6;
const SKY_DEPTH = 255;
const fonts = join(import.meta.dirname, '../../../mobile/assets/fonts');
GlobalFonts.registerFromPath(join(fonts, 'JetBrainsMono-ExtraBold.ttf'), 'Mono');

const smoothstep = (a: number, b: number, x: number): number => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

const clamp = (value: number): number => Math.min(1, Math.max(0, value));
const fract = (value: number): number => value - Math.floor(value);

/** As in the shader, at the first moment. */
function hash(x: number, y: number): number {
  const q = [x, y, x].map((value) => fract(value * 0.1031)) as [number, number, number];
  const sum = q[0] * (q[1] + 33.33) + q[1] * (q[2] + 33.33) + q[2] * (q[0] + 33.33);
  return fract((q[0] + q[1] + 2 * sum) * (q[2] + sum));
}

const progressAt = (y: number, height: number): number =>
  clamp((y / height - GRID_LOOK.top) / (GRID_LOOK.bottom - GRID_LOOK.top));

/** How much the characters of every size are seen at a height, in the order of ATLAS_SIZES. */
function sharesAt(y: number, height: number): [number, number, number] {
  const progress = progressAt(y, height);
  const normal = smoothstep(0.45, 0.75, progress);
  const large = clamp((y / height - GRID_LOOK.bottom) / GRID_LOOK.growth);
  return [normal * (1 - large), normal * large, smoothstep(0, 0.3, progress) * (1 - normal)];
}

/** How much every point is covered by every character, for cells of one size. */
function drawAtlas(width: number, height: number): (glyph: number, x: number, y: number) => number {
  const w = Math.ceil(width);
  const h = Math.ceil(height);
  const atlas = createCanvas(w * GLYPHS.length, h);
  const pen = atlas.getContext('2d');
  pen.font = `${Math.round(width * 1.62)}px Mono`;
  pen.textAlign = 'center';
  pen.textBaseline = 'middle';
  pen.fillStyle = '#fff';
  Array.from(GLYPHS).forEach((glyph, i) => {
    pen.save();
    pen.beginPath();
    pen.rect(i * w, 0, w, h);
    pen.clip();
    pen.fillText(glyph, i * w + width / 2, height * 0.53);
    pen.restore();
  });
  const { data } = pen.getImageData(0, 0, atlas.width, h);
  return (glyph, x, y) => data[(y * atlas.width + glyph * w + x) * 4 + 3]! / 255;
}

export interface Drawing {
  size: GridSize;
  shades: Uint8Array;
  /** The same as mobile/src/render/gridSource.ts. Rush is from 0 to 1. */
  draw: (grid: Uint8Array, detail: Uint8Array, rush: number) => Canvas;
}

/** Colors the grids of the renderer like the shader of the app does. */
export function createDrawing(width: number, height: number, theme: Theme): Drawing {
  const palette = createScenePalette({ ...DEFAULT_SKIN, theme });
  const danger = toRgb(DANGER_COLORS.orange).map((value) => value * 255);
  const ball = toRgb(BALL_COLORS.blue).map((value) => value * 255);
  const cw = Math.round(width / COLUMNS);
  const ch = Math.round(cw * CELL_ASPECT);
  const size = {
    columns: Math.ceil(width / cw),
    rows: Math.ceil(height / ch),
    cellWidth: cw,
    cellHeight: ch,
  };
  const layers = ATLAS_SIZES.map(({ scale }, which) => ({
    w: cw * scale,
    h: ch * scale,
    which,
    inkAt: drawAtlas(cw * scale, ch * scale),
  }));
  const inkAt = layers[0]!.inkAt;
  const coverage = Array.from(GLYPHS, (_, glyph) => {
    let sum = 0;
    for (let y = 0; y < ch; y++) for (let x = 0; x < cw; x++) sum += inkAt(glyph, x, y);
    return sum / (cw * ch);
  });
  const shades = brightnessGlyphs(coverage);
  const cellAt = (x: number, y: number): number =>
    (Math.floor(y / ch) * size.columns + Math.floor(x / cw)) * 4;
  const pointAt = (x: number, y: number): number =>
    (Math.floor((y * DETAIL) / ch) * size.columns * DETAIL + Math.floor((x * DETAIL) / cw)) * 4;
  /** Mixes the color of the characters of a cell into the color of a point. */
  const paint = (rgb: number[], cells: Uint8Array, at: number, share: number): void => {
    const tint = cells[at + 2]!;
    const other = tint < 128 ? danger : ball;
    const part = tint < 128 ? tint / 127 : (tint - 128) / 127;
    for (let k = 0; k < 3; k++) {
      const own = palette.pixels[cells[at + 3]! * 4 + k]!;
      rgb[k]! += (own + (other[k]! - own) * part - rgb[k]!) * share;
    }
  };

  const draw = (grid: Uint8Array, detail: Uint8Array, rush: number): Canvas => {
    /** The shape of the characters at a pixel, and their light. */
    const lettersAt = (x: number, y: number, material: number): [number, number] => {
      let shape = 0;
      let light = 0;
      for (const { w, h, which, inkAt: ink } of layers) {
        const column = Math.floor(x / w);
        const row = Math.floor(y / h);
        const share = sharesAt((row + 0.5) * h, height)[which]!;
        if (share <= 0) continue;
        // The last cells reach over the edge of the picture.
        const middleX = Math.min((column + 0.5) * w, size.columns * cw - 1);
        const middleY = Math.min((row + 0.5) * h, size.rows * ch - 1);
        const spot = pointAt(middleX, middleY);
        if (detail[spot + 3] !== material || detail[spot] === SKY_DEPTH) continue;
        const change = (hash(column, row) - 0.5) * 0.3 * GRID_LOOK.life;
        const own = clamp((detail[spot + 1]! / 255) ** GRID_LOOK.density + change);
        const cell = cellAt(middleX, middleY);
        const chosen = grid[cell]! >= DRAWN_GLYPH_FLAG && grid[cell + 3] === material;
        const glyph = chosen ? grid[cell]! - DRAWN_GLYPH_FLAG : shades[Math.floor(own * 255)]!;
        shape += share * ink(glyph, Math.floor(x - column * w), Math.floor(y - row * h));
        light += share * own;
      }
      return [shape, light];
    };
    const canvas = createCanvas(width, height);
    const context = canvas.getContext('2d');
    const image = context.createImageData(width, height);
    const rgb = [0, 0, 0];
    for (let py = 0; py < height; py++) {
      for (let px = 0; px < width; px++) {
        const x = px + 0.5;
        const y = py + 0.5;
        const cell = cellAt(x, y);
        const part = grid[cell + 3]! % 8;
        const cells = part === BALL ? grid : detail;
        const at = part === BALL ? cell : pointAt(x, y);
        const light = cells[at + 1]! / 255;
        const material = cells[at + 3]!;
        const fill = (palette.width + material) * 4;
        const far = part >= BALL || cells[at] === SKY_DEPTH;
        const change = far ? 0 : smoothstep(0, 1, progressAt(y, height));
        const dark = 1 - (1 - GRID_LOOK.fill) * change;
        for (let k = 0; k < 3; k++) rgb[k] = palette.pixels[fill + k]! * dark;
        const glow = (light * palette.pixels[fill + 3]!) / 255;
        paint(rgb, cells, at, glow * (1 - (1 - GRID_LOOK.glow) * change));
        if (part >= BALL) {
          const shape = inkAt(grid[cell]! & ~DRAWN_GLYPH_FLAG, px % cw, py % ch);
          paint(rgb, grid, cell, shape * (0.2 + (0.8 * grid[cell + 1]!) / 255));
        } else {
          const relief = palette.pixels[material * 4 + 3]! / 255;
          const [shape, own] = lettersAt(x, y, material);
          const strength = relief * (0.3 + 0.7 * own) * (1 - GRID_LOOK.calm * rush);
          paint(rgb, cells, at, clamp(shape * strength));
        }
        image.data.set([rgb[0]!, rgb[1]!, rgb[2]!, 255], (py * width + px) * 4);
      }
    }
    context.putImageData(image, 0, 0);
    return canvas;
  };
  return { size, shades, draw };
}
