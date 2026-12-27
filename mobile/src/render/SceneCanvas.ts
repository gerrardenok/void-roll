import { AlphaType, ColorType } from '@shopify/react-native-skia';
import type { SkTypeface } from '@shopify/react-native-skia';
import { asciiRenderer, CELL_ASPECT } from '@void-roll/game-native';
import type { SceneWriter } from '@void-roll/game-native';
import { DEFAULT_SKIN } from '../theme/palette';
import type { Skin } from '../theme/palette';
import { createSceneLook } from '../theme/sceneLook';
import { createGlyphAtlas } from './glyphAtlas';
import type { ViewSize } from './GridView';

/** Characters across the screen. */
const COLUMNS = 124;
const MIN_CELL_WIDTH = 4;

/**
 * Gives the scenes of the game to the thread that draws them with the video chip.
 * The font is drawn into an atlas here, the rest is in packages/game-native/cpp/gpu.
 */
export class SceneCanvas {
  private size: ViewSize | null = null;
  private typeface: SkTypeface | null = null;
  private coarse = 1;

  constructor() {
    this.setSkin(DEFAULT_SKIN, false);
  }

  setTypeface(typeface: SkTypeface): void {
    this.typeface = typeface;
    this.updateGlyphs();
  }

  resize(size: ViewSize): void {
    const old = this.size;
    if (old && old.width === size.width && old.height === size.height) return;
    this.size = size;
    this.updateGlyphs();
  }

  /** Larger characters for phones that cannot keep up. */
  setCoarse(coarse: number): void {
    if (this.coarse === coarse) return;
    this.coarse = coarse;
    this.updateGlyphs();
  }

  setSkin(skin: Skin, festive: boolean): void {
    asciiRenderer.setLook(createSceneLook(skin, festive).buffer as ArrayBuffer);
  }

  draw(scene: SceneWriter): void {
    asciiRenderer.drawScene(scene.buffer, scene.length);
  }

  private updateGlyphs(): void {
    const { size, typeface, coarse } = this;
    if (!size || !typeface || !size.width) return;
    const cellWidth = Math.max(
      MIN_CELL_WIDTH,
      Math.round(((size.width * size.pixelRatio) / COLUMNS) * coarse),
    );
    const cellHeight = Math.round(cellWidth * CELL_ASPECT);
    const { image, brightness } = createGlyphAtlas(typeface, cellWidth, cellHeight);
    const width = image.width();
    const height = image.height();
    const colors = image.readPixels(0, 0, {
      width,
      height,
      colorType: ColorType.RGBA_8888,
      alphaType: AlphaType.Premul,
    });
    image.dispose();
    if (!colors) throw new Error('The glyph atlas cannot be read');
    const pixels = new Uint8Array(width * height);
    for (let i = 0; i < pixels.length; i++) pixels[i] = colors[i * 4 + 3]!;
    asciiRenderer.setGlyphs(
      width,
      height,
      cellWidth,
      cellHeight,
      pixels.buffer as ArrayBuffer,
      brightness.buffer as ArrayBuffer,
    );
  }
}
