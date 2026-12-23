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
import { asciiRenderer, CELL_ASPECT } from '@void-roll/game-native';
import type { SceneWriter } from '@void-roll/game-native';
import { BALL_COLORS, DANGER_COLORS, DEFAULT_SKIN, toRgb, WORLD_COLORS } from '../theme/palette';
import type { Skin } from '../theme/palette';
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
  atlas: SkShader;
}

/** In the order of the uniforms of the shader. */
const shaderColors = ({ world, danger, ball }: Skin): number[] => [
  ...toRgb(WORLD_COLORS[world]),
  ...toRgb(DANGER_COLORS[danger]),
  ...toRgb(BALL_COLORS[ball]),
];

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

  get ready(): boolean {
    return this.layout !== null;
  }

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

  setSkin(skin: Skin): void {
    this.colors = shaderColors(skin);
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
    asciiRenderer.resize(columns, rows, cellWidth, cellHeight, brightness.buffer as ArrayBuffer);
    this.layout?.atlas.dispose();
    this.layout = {
      columns,
      rows,
      cellWidth,
      cellHeight,
      grid,
      bytes: new Uint8Array(grid),
      atlas: image.makeShaderOptions(
        TileMode.Decal,
        TileMode.Decal,
        FilterMode.Nearest,
        MipmapMode.None,
      ),
    };
    image.dispose();
  }

  draw(scene: SceneWriter): void {
    const { layout, size, viewId } = this;
    if (!layout || !size || viewId === null) return;
    if (!asciiRenderer.render(scene.buffer, scene.length, layout.grid)) return;
    const { columns, rows, cellWidth, cellHeight, bytes, atlas } = layout;
    const data = Skia.Data.fromBytes(bytes);
    const info = {
      width: columns,
      height: rows,
      colorType: ColorType.RGBA_8888,
      alphaType: AlphaType.Opaque,
    };
    const image = Skia.Image.MakeImage(info, data, columns * 4);
    data.dispose();
    if (!image) return;
    const grid = image.makeShaderOptions(
      TileMode.Clamp,
      TileMode.Clamp,
      FilterMode.Nearest,
      MipmapMode.None,
    );
    const uniforms = [cellWidth, cellHeight, ...this.colors];
    const shader = this.effect.makeShaderWithChildren(uniforms, [atlas, grid]);
    this.paint.setShader(shader);
    const canvas = this.recorder.beginRecording(Skia.XYWHRect(0, 0, size.width, size.height));
    canvas.scale(1 / size.pixelRatio, 1 / size.pixelRatio);
    canvas.drawPaint(this.paint);
    const picture = this.recorder.finishRecordingAsPicture();
    SkiaViewApi.setJsiProperty(viewId, 'picture', picture);
    SkiaViewApi.requestRedraw(viewId);
    // The view holds its own reference; waiting for the collector would pile up memory.
    for (const object of [picture, shader, grid, image]) object.dispose();
  }
}
