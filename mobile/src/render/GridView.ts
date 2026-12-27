import {
  AlphaType,
  ColorType,
  FilterMode,
  MipmapMode,
  Skia,
  TileMode,
} from '@shopify/react-native-skia';
import type {
  ISkiaViewApi,
  SkRuntimeEffect,
  SkShader,
  SkTypeface,
} from '@shopify/react-native-skia';
import { asciiRenderer, CELL_ASPECT, DETAIL } from '@void-roll/game-native';
import type { SceneWriter } from '@void-roll/game-native';
import { BALL_COLORS, DANGER_COLORS, DEFAULT_SKIN, toRgb } from '../theme/palette';
import type { Skin } from '../theme/palette';
import { createScenePalette } from '../theme/scenePalette';
import { createGlyphAtlas } from './glyphAtlas';
import { createGridEffect } from './gridShader';

/** Set by the library; lets a picture reach the view without React. */
declare const SkiaViewApi: ISkiaViewApi;

/** Characters across the screen. */
const COLUMNS = 124;
const MIN_CELL_WIDTH = 4;

export interface ViewSize {
  /** Points. */
  width: number;
  height: number;
  pixelRatio: number;
}

interface Layout {
  columns: number;
  rows: number;
  cellWidth: number;
  cellHeight: number;
  grid: ArrayBuffer;
  bytes: Uint8Array;
  detail: ArrayBuffer;
  detailBytes: Uint8Array;
  atlas: SkShader;
  /** A glyph for every brightness. */
  shades: SkShader;
}

/** In the order of the uniforms of the shader. */
const shaderColors = ({ danger, ball }: Skin): number[] => [
  ...toRgb(DANGER_COLORS[danger]),
  ...toRgb(BALL_COLORS[ball]),
];

/** From 0 to 1, over the same speeds as fast_ in cpp/AsciiRenderer.cpp. */
const rushOf = (speed: number): number => Math.min(1, Math.max(0, (speed - 9) / 11));

/** Bytes without a color space or transparency: the shader reads them as numbers. */
function createDataShader(bytes: Uint8Array, width: number, height: number): SkShader | null {
  const data = Skia.Data.fromBytes(bytes);
  // The last byte is data too. Premultiplied means that Skia does not multiply by it.
  const info = { width, height, colorType: ColorType.RGBA_8888, alphaType: AlphaType.Premul };
  const image = Skia.Image.MakeImage(info, data, width * 4);
  data.dispose();
  if (!image) return null;
  const shader = image.makeShaderOptions(
    TileMode.Clamp,
    TileMode.Clamp,
    FilterMode.Nearest,
    MipmapMode.None,
  );
  // The shader holds its own reference.
  image.dispose();
  return shader;
}

function createShadesShader(brightness: Uint8Array): SkShader {
  const pixels = new Uint8Array(brightness.length * 4);
  brightness.forEach((glyph, i) => (pixels[i * 4] = glyph));
  const shader = createDataShader(pixels, brightness.length, 1);
  if (!shader) throw new Error('No memory for the shades');
  return shader;
}

function createPaletteShader(skin: Skin): SkShader {
  const { pixels, width, height } = createScenePalette(skin);
  const shader = createDataShader(pixels, width, height);
  if (!shader) throw new Error('No memory for the palette');
  return shader;
}

/**
 * Shows the frames of the native renderer. The picture goes straight to the Skia view,
 * so a frame never touches React.
 */
export class GridView {
  private readonly effect: SkRuntimeEffect = createGridEffect();
  private readonly paint = Skia.Paint();
  private readonly recorder = Skia.PictureRecorder();
  private viewId: number | null = null;
  private layout: Layout | null = null;
  private size: ViewSize | null = null;
  private typeface: SkTypeface | null = null;
  private coarse = 1;
  private colors = shaderColors(DEFAULT_SKIN);
  private palette = createPaletteShader(DEFAULT_SKIN);

  /** Connects the frames to a mounted Skia view, null disconnects them. */
  attach(viewId: number | null): void {
    this.viewId = viewId;
  }

  setTypeface(typeface: SkTypeface): void {
    this.typeface = typeface;
    this.updateLayout();
  }

  resize(size: ViewSize): void {
    const old = this.size;
    if (old && old.width === size.width && old.height === size.height) return;
    this.size = size;
    this.updateLayout();
  }

  /** Larger characters for phones that cannot keep up. */
  setCoarse(coarse: number): void {
    if (this.coarse === coarse) return;
    this.coarse = coarse;
    this.updateLayout();
  }

  /** The grids have no New Year look, only the 3D scene does. */
  setSkin(skin: Skin): void {
    const old = this.palette;
    this.palette = createPaletteShader(skin);
    this.colors = shaderColors(skin);
    old.dispose();
  }

  private updateLayout(): void {
    const { size, typeface, coarse } = this;
    if (!size || !typeface || !size.width || !size.height) return;
    const width = size.width * size.pixelRatio;
    const height = size.height * size.pixelRatio;
    const cellWidth = Math.max(MIN_CELL_WIDTH, Math.round((width / COLUMNS) * coarse));
    const cellHeight = Math.round(cellWidth * CELL_ASPECT);
    const columns = Math.ceil(width / cellWidth);
    const rows = Math.ceil(height / cellHeight);
    const { image, brightness } = createGlyphAtlas(typeface, cellWidth, cellHeight);
    const grid = new ArrayBuffer(columns * rows * 4);
    const detail = new ArrayBuffer(grid.byteLength * DETAIL * DETAIL);
    asciiRenderer.resize(columns, rows, cellWidth, cellHeight, brightness.buffer as ArrayBuffer);
    this.layout?.atlas.dispose();
    this.layout?.shades.dispose();
    this.layout = {
      columns,
      rows,
      cellWidth,
      cellHeight,
      grid,
      bytes: new Uint8Array(grid),
      detail,
      detailBytes: new Uint8Array(detail),
      atlas: image.makeShaderOptions(
        TileMode.Decal,
        TileMode.Decal,
        FilterMode.Nearest,
        MipmapMode.None,
      ),
      shades: createShadesShader(brightness),
    };
    image.dispose();
  }

  draw(scene: SceneWriter): void {
    const { layout, size, viewId } = this;
    if (!layout || !size || viewId === null) return;
    if (!asciiRenderer.render(scene.buffer, scene.length, layout.grid, layout.detail)) return;
    const { columns, rows, cellWidth, cellHeight, bytes, detailBytes, atlas, shades } = layout;
    const grid = createDataShader(bytes, columns, rows);
    if (!grid) return;
    const detail = createDataShader(detailBytes, columns * DETAIL, rows * DETAIL);
    if (!detail) {
      grid.dispose();
      return;
    }
    const uniforms = [
      cellWidth,
      cellHeight,
      size.height * size.pixelRatio,
      rushOf(scene.speed),
      scene.glyphTime,
      ...this.colors,
    ];
    const shader = this.effect.makeShaderWithChildren(uniforms, [
      atlas,
      grid,
      detail,
      this.palette,
      shades,
    ]);
    this.paint.setShader(shader);
    const canvas = this.recorder.beginRecording(Skia.XYWHRect(0, 0, size.width, size.height));
    canvas.scale(1 / size.pixelRatio, 1 / size.pixelRatio);
    canvas.drawPaint(this.paint);
    const picture = this.recorder.finishRecordingAsPicture();
    SkiaViewApi.setJsiProperty(viewId, 'picture', picture);
    SkiaViewApi.requestRedraw(viewId);
    // The view holds its own reference; waiting for the collector would pile up memory.
    for (const object of [picture, shader, grid, detail]) object.dispose();
  }
}
