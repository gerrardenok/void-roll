import { join } from 'node:path';
import { createCanvas, GlobalFonts } from '@napi-rs/canvas';
import type { Canvas } from '@napi-rs/canvas';
import { BALL_COLORS, DANGER_COLORS, DEFAULT_SKIN, toRgb } from '../../../mobile/src/theme/palette';
import type { Theme } from '../../../mobile/src/theme/palette';
import { createScenePalette } from '../../../mobile/src/theme/scenePalette';
import { brightnessGlyphs, CELL_ASPECT, DETAIL, DRAWN_GLYPH_FLAG, GLYPHS } from '../src/glyphs';
import type { GridSize } from './host';

const COLUMNS = 124;
const BALL = 6;
const fonts = join(import.meta.dirname, '../../../mobile/assets/fonts');
GlobalFonts.registerFromPath(join(fonts, 'JetBrainsMono-ExtraBold.ttf'), 'Mono');

const smoothstep = (a: number, b: number, x: number): number => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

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
  const layers = [
    { scale: 0.5, band: [8, 12, 16, 30] },
    { scale: 1, band: [3.4, 4.6, 8, 12] },
    { scale: 2, band: [-2, -1, 3.4, 4.6] },
  ].map(({ scale, band }) => {
    const shares = Float64Array.from(
      { length: 256 },
      (_, d) => smoothstep(band[0]!, band[1]!, d / 4) * (1 - smoothstep(band[2]!, band[3]!, d / 4)),
    );
    return { w: cw * scale, h: ch * scale, shares, inkAt: drawAtlas(cw * scale, ch * scale) };
  });
  const inkAt = layers[1]!.inkAt;
  const coverage = Array.from(GLYPHS, (_, glyph) => {
    let sum = 0;
    for (let y = 0; y < ch; y++) for (let x = 0; x < cw; x++) sum += inkAt(glyph, x, y);
    return sum / (cw * ch);
  });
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
    const shapeAt = (x: number, y: number, material: number): number => {
      let shape = 0;
      for (const { w, h, shares, inkAt: ink } of layers) {
        const left = Math.floor(x / w) * w;
        const top = Math.floor(y / h) * h;
        // The last cells reach over the edge of the picture.
        const middleX = Math.min(left + w / 2, size.columns * cw - 1);
        const middleY = Math.min(top + h / 2, size.rows * ch - 1);
        const share = shares[detail[pointAt(middleX, middleY)]!]!;
        const cell = cellAt(middleX, middleY);
        if (share <= 0 || grid[cell + 3] !== material) continue;
        shape +=
          share * ink(grid[cell]! & ~DRAWN_GLYPH_FLAG, Math.floor(x - left), Math.floor(y - top));
      }
      return shape;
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
        for (let k = 0; k < 3; k++) rgb[k] = palette.pixels[fill + k]!;
        paint(rgb, cells, at, (light * palette.pixels[fill + 3]!) / 255);
        if (part >= BALL) {
          const shape = inkAt(grid[cell]! & ~DRAWN_GLYPH_FLAG, px % cw, py % ch);
          paint(rgb, grid, cell, shape * (0.2 + (0.8 * grid[cell + 1]!) / 255));
        } else {
          const relief = palette.pixels[material * 4 + 3]! / 255;
          const strength = relief * (1 - 0.6 * rush) * (0.2 + 0.8 * light);
          if (strength > 0) paint(rgb, cells, at, shapeAt(x, y, material) * strength);
        }
        image.data.set([rgb[0]!, rgb[1]!, rgb[2]!, 255], (py * width + px) * 4);
      }
    }
    context.putImageData(image, 0, 0);
    return canvas;
  };
  return { size, shades: brightnessGlyphs(coverage), draw };
}
