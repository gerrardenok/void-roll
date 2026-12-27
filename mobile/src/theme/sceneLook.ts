import { Part } from '../../../packages/game-native/src/scene';
import { BALL_COLORS, DANGER_COLORS, toRgb, worldColorOf } from './palette';
import type { Rgb, Skin } from './palette';
import { createScenePalette } from './scenePalette';

/** The colors of the toy that rolls at the New Year: glass and frost. */
const TOY = { glass: '#ff3348', frost: '#fff1c4' } as const;
const SNOW: Rgb = [0.86, 0.92, 1];
const SNOW_SHADE: Rgb = [0.09, 0.13, 0.22];
/** How much of the land is under snow at the New Year, by Biome. The water and the void stay. */
const SNOWY = [0.85, 0.55, 0.8, 0.8, 0.8, 0, 0.95, 0] as const;

const mix = (a: readonly number[], b: readonly number[], share: number): number[] =>
  a.map((value, i) => value + (b[i]! - value) * share);

const PAINTED = [Part.Road, Part.Edge, Part.Land, Part.Structure];
const PARTS = 8;

/**
 * The colors of the 3D scene, four numbers each, in the order of Look in
 * packages/game-native/cpp/gpu/Frame.h: ink and fill of the painted parts of every location,
 * then danger, ball, its second color, ink and fill of the sky, particles.
 */
export function createSceneLook(skin: Skin, holiday = false): Float32Array {
  const { width, pixels } = createScenePalette(skin);
  const colored = skin.theme === 'locations';
  const colors: (readonly number[])[] = [];
  const read = (row: number, material: number): number[] =>
    Array.from({ length: 3 }, (_, i) => pixels[(row * width + material) * 4 + i]! / 255);
  for (let location = 0; location < width / PARTS; location++) {
    for (const part of PAINTED) {
      const snow = colored && holiday && part === Part.Land ? SNOWY[location]! : 0;
      const material = location * PARTS + part;
      colors.push(mix(read(0, material), SNOW, snow), mix(read(1, material), SNOW_SHADE, snow));
    }
  }
  colors.push(
    toRgb(DANGER_COLORS[skin.danger]),
    toRgb(holiday ? TOY.glass : BALL_COLORS[skin.ball]),
    toRgb(holiday ? TOY.frost : worldColorOf(skin)),
    read(0, Part.Sky),
    read(1, Part.Sky),
    read(0, Part.Particle),
  );
  return Float32Array.from(colors.flatMap((color) => [...color, 1]));
}
