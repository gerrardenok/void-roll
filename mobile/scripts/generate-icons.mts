// Draws the app icons and the splash image: npm run icons
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { crc32, deflateSync } from 'node:zlib';
import { createCanvas, GlobalFonts } from '@napi-rs/canvas';
import type { Canvas } from '@napi-rs/canvas';

const mobile = join(import.meta.dirname, '..');
const res = join(mobile, 'android/app/src/main/res');
const catalog = join(mobile, 'ios/VoidRoll/Images.xcassets');
GlobalFonts.registerFromPath(join(mobile, 'assets/fonts/JetBrainsMono-ExtraBold.ttf'), 'Mono');

const VOID = '#050505';
const LIGHT = '#f4f4f0';
/** From the darkest to the brightest. */
const SHADES = Array.from(':-=+*#%@');
const COLUMNS = 11;
const ROWS = 8;

interface Look {
  /** The side of the picture. */
  size: number;
  /** The diameter of the ball as a share of the side. */
  ball: number;
  background?: string;
  round?: boolean;
}

/** The ball of the game, a lit sphere of characters, with the slashes of VOID//ROLL on it. */
function drawLogo(size: number, diameter: number): Canvas {
  const canvas = createCanvas(size, size);
  const pen = canvas.getContext('2d');
  const middle = size / 2;
  pen.textAlign = 'center';
  pen.textBaseline = 'middle';
  pen.fillStyle = LIGHT;
  pen.font = `${(diameter / COLUMNS) * 1.55}px Mono`;
  for (let row = 0; row < ROWS; row++) {
    for (let column = 0; column < COLUMNS; column++) {
      const x = ((column + 0.5) / COLUMNS) * 2 - 1;
      const y = ((row + 0.5) / ROWS) * 2 - 1;
      const flat = x * x + y * y;
      if (flat > 1) continue;
      const z = Math.sqrt(1 - flat);
      const light = Math.min(1, 0.2 + Math.max(0, -0.5 * x - 0.6 * y + 0.62 * z));
      const shade = SHADES[Math.min(SHADES.length - 1, Math.floor(light * SHADES.length))]!;
      pen.globalAlpha = 0.5 + 0.5 * light;
      pen.fillText(shade, middle + (x * diameter) / 2, middle + (y * diameter) / 2);
    }
  }
  pen.globalAlpha = 1;
  pen.font = `${diameter * 0.775}px Mono`;
  const { actualBoundingBoxAscent, actualBoundingBoxDescent } = pen.measureText('/');
  const baseline = middle + (actualBoundingBoxAscent - actualBoundingBoxDescent) / 2;
  const places = [-1, 1].map((side) => middle + side * diameter * 0.15625);
  // An empty edge keeps the slashes apart from the ball.
  pen.globalCompositeOperation = 'destination-out';
  pen.miterLimit = 10;
  pen.lineWidth = diameter * 0.085;
  for (const place of places) pen.strokeText('/', place, baseline);
  pen.globalCompositeOperation = 'source-over';
  for (const place of places) pen.fillText('/', place, baseline);
  return canvas;
}

function draw({ size, ball, background, round = false }: Look): Canvas {
  const logo = drawLogo(size, size * ball);
  if (!background) return logo;
  const canvas = createCanvas(size, size);
  const pen = canvas.getContext('2d');
  pen.fillStyle = background;
  if (round) {
    pen.beginPath();
    pen.arc(size / 2, size / 2, size / 2, 0, Math.PI * 2);
    pen.fill();
  } else pen.fillRect(0, 0, size, size);
  pen.drawImage(logo, 0, 0);
  return canvas;
}

function chunk(type: string, data: Buffer): Buffer {
  const body = Buffer.concat([Buffer.from(type, 'latin1'), data]);
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length);
  const sum = Buffer.alloc(4);
  sum.writeUInt32BE(crc32(body));
  return Buffer.concat([length, body, sum]);
}

/** A PNG without an alpha channel: the App Store refuses icons that have one. */
function encodeOpaque(canvas: Canvas): Buffer {
  const { width, height } = canvas;
  const pixels = canvas.getContext('2d').getImageData(0, 0, width, height).data;
  const rows = Buffer.alloc((width * 3 + 1) * height);
  let at = 0;
  for (let y = 0; y < height; y++) {
    at++;
    for (let x = 0; x < width; x++) {
      const from = (y * width + x) * 4;
      for (let k = 0; k < 3; k++) rows[at++] = pixels[from + k]!;
    }
  }
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header.set([8, 2], 8);
  return Buffer.concat([
    Buffer.from('\x89PNG\r\n\x1a\n', 'latin1'),
    chunk('IHDR', header),
    chunk('IDAT', deflateSync(rows, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

function save(path: string, look: Look): void {
  mkdirSync(dirname(path), { recursive: true });
  const canvas = draw(look);
  const opaque = look.background !== undefined && !look.round;
  writeFileSync(path, opaque ? encodeOpaque(canvas) : canvas.toBuffer('image/png'));
}

const DENSITIES = { mdpi: 1, hdpi: 1.5, xhdpi: 2, xxhdpi: 3, xxxhdpi: 4 };
for (const [name, scale] of Object.entries(DENSITIES)) {
  const directory = join(res, `mipmap-${name}`);
  const old = { size: 48 * scale, ball: 0.78125, background: VOID };
  save(join(directory, 'ic_launcher.png'), old);
  save(join(directory, 'ic_launcher_round.png'), { ...old, round: true });
  // Launchers may cut everything outside of the 66 middle points of 108.
  const layer = { size: 108 * scale, ball: 0.58 };
  save(join(directory, 'ic_launcher_foreground.png'), layer);
  save(join(directory, 'ic_launcher_monochrome.png'), layer);
}
save(join(catalog, 'AppIcon.appiconset/icon.png'), { size: 1024, ball: 0.78125, background: VOID });
for (const scale of [2, 3]) {
  save(join(catalog, `Splash.imageset/splash@${scale}x.png`), { size: 160 * scale, ball: 1 });
}
save(join(mobile, 'store/play-icon.png'), { size: 512, ball: 0.78125, background: VOID });
