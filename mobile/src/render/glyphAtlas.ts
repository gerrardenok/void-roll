import { ColorType, AlphaType, Skia } from '@shopify/react-native-skia';
import type { SkImage, SkTypeface } from '@shopify/react-native-skia';
import { brightnessGlyphs, GLYPHS } from '@void-roll/game-native';

export interface GlyphAtlas {
  /** All the characters in a row, each in a cell of the grid. Below are rows of large and small ones. */
  image: SkImage;
  brightness: Uint8Array;
}

/** Sizes of the characters and where their rows begin, in cells. The shader knows them too. */
const SIZES = [
  { scale: 1, top: 0 },
  { scale: 2, top: 1 },
  { scale: 0.5, top: 3 },
] as const;
const ATLAS_ROWS = 3.5;

/** Draws the characters of the renderer with the font of the game. */
export function createGlyphAtlas(
  typeface: SkTypeface,
  cellWidth: number,
  cellHeight: number,
): GlyphAtlas {
  const surface = Skia.Surface.Make(
    cellWidth * GLYPHS.length * 2,
    Math.ceil(cellHeight * ATLAS_ROWS),
  );
  if (!surface) throw new Error('No memory for the glyph atlas');
  const canvas = surface.getCanvas();
  const paint = Skia.Paint();
  paint.setColor(Skia.Color('white'));
  for (const { scale, top } of SIZES) {
    const width = cellWidth * scale;
    const height = cellHeight * scale;
    const y = cellHeight * top;
    const font = Skia.Font(typeface, Math.round(width * 1.62));
    const { ascent, descent } = font.getMetrics();
    const baseline = y + height * 0.53 - (ascent + descent) / 2;
    const advances = font.getGlyphWidths(font.getGlyphIDs(GLYPHS));
    Array.from(GLYPHS).forEach((glyph, i) => {
      canvas.save();
      // A wide glyph must not leak into its neighbour.
      canvas.clipRect(Skia.XYWHRect(i * width, y, width, height), 1, false);
      canvas.drawText(glyph, (i + 0.5) * width - advances[i]! / 2, baseline, paint, font);
      canvas.restore();
    });
  }
  surface.flush();
  const image = surface.makeImageSnapshot();
  return { image, brightness: brightnessGlyphs(measureCoverage(image, cellWidth, cellHeight)) };
}

function measureCoverage(image: SkImage, cellWidth: number, cellHeight: number): number[] {
  const width = image.width();
  const pixels = image.readPixels(0, 0, {
    width,
    height: cellHeight,
    colorType: ColorType.RGBA_8888,
    alphaType: AlphaType.Premul,
  });
  if (!pixels) throw new Error('The glyph atlas cannot be read');
  return Array.from(GLYPHS, (_, glyph) => {
    let sum = 0;
    for (let y = 0; y < cellHeight; y++) {
      for (let x = 0; x < cellWidth; x++) {
        sum += pixels[(y * width + glyph * cellWidth + x) * 4 + 3]!;
      }
    }
    return sum / (cellWidth * cellHeight * 255);
  });
}
