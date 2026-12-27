import { ATLAS_SIZES } from '../../mobile/src/render/gridLook';
import font from '../../mobile/assets/fonts/JetBrainsMono-ExtraBold.ttf';
import { brightnessGlyphs, CELL_ASPECT, GLYPHS } from '../../packages/game-native/src/glyphs';

/** The font of the game, for the characters and for the page. */
export async function loadFont(): Promise<void> {
  // The build puts the file here as a data: address.
  const address = font as unknown as string;
  document.fonts.add(await new FontFace('Mono', `url(${address})`).load());
}

/** The same atlas as in mobile/src/render/glyphAtlas.ts. */
export function drawAtlas(cellWidth: number) {
  const cellHeight = Math.round(cellWidth * CELL_ASPECT);
  const largest = Math.max(...ATLAS_SIZES.map(({ scale }) => scale));
  const width = cellWidth * GLYPHS.length * largest;
  const height = Math.ceil(cellHeight * Math.max(...ATLAS_SIZES.map((s) => s.top + s.scale)));
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const pen = canvas.getContext('2d', { willReadFrequently: true })!;
  pen.textAlign = 'center';
  pen.textBaseline = 'middle';
  pen.fillStyle = '#fff';
  for (const { scale, top } of ATLAS_SIZES) {
    const w = cellWidth * scale;
    const h = cellHeight * scale;
    pen.font = `${Math.round(w * 1.62)}px Mono`;
    Array.from(GLYPHS).forEach((glyph, i) => {
      pen.save();
      pen.beginPath();
      pen.rect(i * w, cellHeight * top, w, h);
      pen.clip();
      pen.fillText(glyph, (i + 0.5) * w, cellHeight * top + h * 0.53);
      pen.restore();
    });
  }
  const { data } = pen.getImageData(0, 0, width, height);
  const pixels = Uint8Array.from({ length: width * height }, (_, i) => data[i * 4 + 3]!);
  const coverage = Array.from(GLYPHS, (_, glyph) => {
    let sum = 0;
    for (let y = 0; y < cellHeight; y++) {
      for (let x = 0; x < cellWidth; x++) sum += pixels[y * width + glyph * cellWidth + x]!;
    }
    return sum / (cellWidth * cellHeight * 255);
  });
  return { width, height, pixels, cellWidth, cellHeight, shades: brightnessGlyphs(coverage) };
}
