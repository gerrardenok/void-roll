import { Part } from '../../../packages/game-native/src/scene';
import { BALL_COLORS, DANGER_COLORS, toRgb, worldColorOf } from './palette';
import type { Skin } from './palette';
import { createScenePalette } from './scenePalette';

const PAINTED = [Part.Road, Part.Edge, Part.Land, Part.Structure];
const PARTS = 8;

/**
 * The colors of the 3D scene, four numbers each, in the order of Look in
 * packages/game-native/cpp/gpu/Frame.h: ink and fill of the painted parts of every location,
 * then danger, ball, its second color, ink and fill of the sky, particles.
 */
export function createSceneLook(skin: Skin): Float32Array {
  const { width, pixels } = createScenePalette(skin);
  const colors: (readonly number[])[] = [];
  const read = (row: number, material: number): number[] =>
    Array.from({ length: 3 }, (_, i) => pixels[(row * width + material) * 4 + i]! / 255);
  for (let location = 0; location < width / PARTS; location++) {
    for (const part of PAINTED) {
      colors.push(read(0, location * PARTS + part), read(1, location * PARTS + part));
    }
  }
  colors.push(
    toRgb(DANGER_COLORS[skin.danger]),
    toRgb(BALL_COLORS[skin.ball]),
    toRgb(worldColorOf(skin)),
    read(0, Part.Sky),
    read(1, Part.Sky),
    read(0, Part.Particle),
  );
  return Float32Array.from(colors.flatMap((color) => [...color, 1]));
}
