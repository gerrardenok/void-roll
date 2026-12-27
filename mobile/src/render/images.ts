import { Skia } from '@shopify/react-native-skia';
import type { SkCanvas } from '@shopify/react-native-skia';
import { asciiRenderer, BALL_PREVIEW } from '@void-roll/game-native';
import { PixelRatio } from 'react-native';
import { getTypeface } from '../theme/fonts';
import { areColorsClose } from '../theme/palette';
import type { Colors } from '../theme/useColors';
import { FESTIVE } from './festiveShapes';
import type { FestiveName } from './festiveShapes';
import { BRANDS, ICONS } from './iconShapes';
import type { BrandName, IconName } from './iconShapes';

export interface Picture {
  uri: string;
  width: number;
  height: number;
}

const cache = new Map<string, Picture>();

/** Draws a small picture once and keeps it as a PNG for the usual image view. */
function drawOnce(
  key: string,
  width: number,
  height: number,
  draw: (canvas: SkCanvas) => void,
): Picture {
  const ready = cache.get(key);
  if (ready) return ready;
  const ratio = PixelRatio.get();
  const surface = Skia.Surface.Make(Math.ceil(width * ratio), Math.ceil(height * ratio));
  if (!surface) return { uri: '', width, height };
  const canvas = surface.getCanvas();
  canvas.scale(ratio, ratio);
  draw(canvas);
  surface.flush();
  const image = surface.makeImageSnapshot();
  const picture = { uri: `data:image/png;base64,${image.encodeToBase64()}`, width, height };
  image.dispose();
  surface.dispose();
  cache.set(key, picture);
  return picture;
}

const ICON_ADVANCE = 0.6;
const ICON_LINE = 0.8;

/** Icons are drawn with the characters of the game. White, so the view can tint them. */
export function iconPicture(name: IconName, size: number): Picture {
  const lines = ICONS[name];
  const columns = Math.max(...lines.map((l) => l.length));
  const advance = size * ICON_ADVANCE;
  const line = size * ICON_LINE;
  const width = columns * advance + 1;
  const height = lines.length * line + 1;
  return drawOnce(`icon:${name}:${size}`, width, height, (canvas) => {
    const font = Skia.Font(getTypeface(), size);
    const paint = Skia.Paint();
    paint.setColor(Skia.Color('white'));
    lines.forEach((text, row) => {
      // One by one: Android rounds the width of small characters, and a whole line gets too long.
      Array.from(text).forEach((character, column) => {
        canvas.drawText(character, column * advance, row * line + size * 0.78, paint, font);
      });
    });
  });
}

export function brandPicture(name: BrandName, size: number): Picture {
  const { path, width, height } = BRANDS[name];
  const scale = size / Math.max(width, height);
  return drawOnce(`brand:${name}:${size}`, size, size, (canvas) => {
    const shape = Skia.Path.MakeFromSVGString(path);
    if (!shape) return;
    const paint = Skia.Paint();
    paint.setColor(Skia.Color('white'));
    paint.setAntiAlias(true);
    canvas.translate((size - width * scale) / 2, (size - height * scale) / 2);
    canvas.scale(scale, scale);
    canvas.drawPath(shape, paint);
  });
}

/** `unit` is the size of one unit of the shape on the screen. */
export function festivePicture(name: FestiveName, unit: number): Picture {
  const {
    box: [left, top, width, height],
    body,
  } = FESTIVE[name];
  return drawOnce(`festive:${name}:${unit}`, width * unit, height * unit, (canvas) => {
    const svg = Skia.SVG.MakeFromString(
      `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="${left} ${top} ${width} ${height}">${body}</svg>`,
    );
    if (!svg) return;
    canvas.scale(unit, unit);
    canvas.drawSvg(svg, width, height);
  });
}

const PREVIEW_SHADES = '.:-=+*%#@';
/** Side of the drawing below, in its own units. */
const PREVIEW_SIDE = 138;
const PREVIEW_CELL = { width: 8, height: 12.4 } as const;

export function ballPicture(pattern: number, { ball, ink }: Colors, size: number): Picture {
  return drawOnce(`ball:${pattern}:${ball}:${ink}:${size}`, size, size, (canvas) => {
    const { columns, rows } = BALL_PREVIEW;
    const cells = new Uint8Array(columns * rows * 3);
    asciiRenderer.drawBallPreview(pattern, areColorsClose(ball, ink), cells.buffer);
    canvas.scale(size / PREVIEW_SIDE, size / PREVIEW_SIDE);
    const font = Skia.Font(getTypeface(), 15);
    const paint = Skia.Paint();
    const { width, height } = PREVIEW_CELL;
    const left = (PREVIEW_SIDE - columns * width) / 2;
    const top = (PREVIEW_SIDE - rows * height) / 2;
    for (let i = 0; i < columns * rows; i++) {
      if (!cells[i * 3 + 2]) continue;
      const light = cells[i * 3]! / 255;
      const x = left + (i % columns) * width;
      const y = top + Math.floor(i / columns) * height;
      paint.setColor(Skia.Color(cells[i * 3 + 1]! > 127 ? ball : ink));
      paint.setAlphaf(light * 0.55);
      canvas.drawRect(Skia.XYWHRect(x, y, width, height), paint);
      paint.setAlphaf(0.25 + 0.75 * light);
      const shade = PREVIEW_SHADES[Math.min(8, Math.floor(light * 9))]!;
      canvas.drawText(shade, x + width / 2 - 4.5, y + 11.5, paint, font);
    }
  });
}
