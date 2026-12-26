import { DANGER_COLORS, toRgb, worldColorOf } from './palette';
import type { Rgb, Skin } from './palette';

/**
 * Colors of the parts of a scene, in the order of Part in packages/game-native/src/scene.ts:
 * sky, road, edge, obstacle, land, structure, ball, particle.
 */
const PARTS = 8;
const OBSTACLE = 3;
const BALL = 6;

/** The color of the characters and the color behind them. */
type Look = readonly [ink: string, fill: string];
interface LocationLooks {
  road: Look;
  edge: Look;
  land: Look;
  structure: Look;
}

/** One sky for all locations, because two of them are often on the screen together. */
const SKY: Look = ['#8c96be', '#080a14'];
const PARTICLE = '#d8dce6';

/** In the order of Biome. The land is dim and the edges are light, so the road never gets lost. */
const LOCATIONS: readonly LocationLooks[] = [
  // Wasteland
  {
    road: ['#a09c94', '#1b1a1c'],
    edge: ['#f0e2c0', '#38342a'],
    land: ['#a8965e', '#1c190e'],
    structure: ['#dcd0b4', '#28241a'],
  },
  // Canyon
  {
    road: ['#96a0b9', '#14171f'],
    edge: ['#ffe2be', '#3c3026'],
    land: ['#b87a68', '#24110e'],
    structure: ['#ebc8aa', '#2a1c18'],
  },
  // City
  {
    road: ['#8c9bbe', '#121622'],
    edge: ['#beebff', '#1e303c'],
    land: ['#6e96e1', '#090e20'],
    structure: ['#bed7ff', '#181e2c'],
  },
  // Arches
  {
    road: ['#a096b4', '#191621'],
    edge: ['#ecd8ff', '#322a40'],
    land: ['#9070b8', '#160e22'],
    structure: ['#d2beeb', '#241c30'],
  },
  // Spikes
  {
    road: ['#96a0aa', '#15191d'],
    edge: ['#e0f0f5', '#2a3438'],
    land: ['#7896a5', '#0c1419'],
    structure: ['#c8dce6', '#1a2429'],
  },
  // Ocean
  {
    road: ['#a5a5a0', '#1b1c1e'],
    edge: ['#fff0cd', '#3a3629'],
    land: ['#4ba5b9', '#061a22'],
    structure: ['#c8e6eb', '#14282e'],
  },
  // Forest
  {
    road: ['#96a5aa', '#14191c'],
    edge: ['#f0f0d7', '#323228'],
    land: ['#60b078', '#081a12'],
    structure: ['#dce6c8', '#1a201a'],
  },
  // Void
  {
    road: ['#a096cd', '#14112a'],
    edge: ['#dcd7ff', '#2a2644'],
    land: ['#8278be', '#0e0b1e'],
    structure: ['#cdc3fa', '#1c1832'],
  },
];

interface Relief {
  /** How much the characters stand out from what is behind them. */
  ink: number;
  /** How much of its light a cell gives to the color behind the character. */
  glow: number;
}
/**
 * By Part. The light behind the characters closes the dark gaps between the rows, which look
 * like an old TV. Only the ball shows its characters clearly: on everything that moves past
 * they would shimmer, so there they are no more than a texture.
 */
const RELIEFS: readonly Relief[] = [
  { ink: 0.1, glow: 0.55 },
  { ink: 0.1, glow: 0.58 },
  { ink: 0.1, glow: 0.62 },
  // Brighter than the rest, because danger must be seen first.
  { ink: 0.1, glow: 0.8 },
  { ink: 0.1, glow: 0.58 },
  { ink: 0.1, glow: 0.62 },
  { ink: 1, glow: 0.36 },
  // Stars and splinters are single characters on the dark.
  { ink: 1, glow: 0 },
];

/** The classic look has almost black behind every character. */
const BLACK: Rgb = [0.012, 0.012, 0.012];
const dimmed = (color: Rgb, share: number): Rgb => [
  color[0] * share,
  color[1] * share,
  color[2] * share,
];

/**
 * The table for the shader, by material: a row of inks and a row of fills. The last byte
 * of them is the ink and the glow of the relief.
 */
export interface ScenePalette {
  width: number;
  height: number;
  /** RGBA. */
  pixels: Uint8Array;
}

export function createScenePalette(skin: Skin): ScenePalette {
  const width = LOCATIONS.length * PARTS;
  const pixels = new Uint8Array(width * 2 * 4);
  const world = toRgb(worldColorOf(skin));
  const danger = toRgb(DANGER_COLORS[skin.danger]);
  const put = (row: number, material: number, color: Rgb, share: number): void => {
    pixels.set(
      [...color, share].map((value) => Math.round(value * 255)),
      (row * width + material) * 4,
    );
  };
  LOCATIONS.forEach(({ road, edge, land, structure }, location) => {
    // The ball and the obstacles wear the colors chosen by the player.
    const looks = [SKY, road, edge, null, land, structure, null, [PARTICLE, SKY[1]] as const];
    looks.forEach((look, part) => {
      const material = location * PARTS + part;
      const colored = skin.theme === 'locations';
      let fill = BLACK;
      if (colored && part === OBSTACLE) fill = dimmed(danger, 0.18);
      else if (colored && look) fill = toRgb(look[1]);
      else if (colored && part === BALL) fill = toRgb(SKY[1]);
      const relief = RELIEFS[part]!;
      put(0, material, colored && look ? toRgb(look[0]) : world, relief.ink);
      put(1, material, fill, relief.glow);
    });
  });
  return { width, height: 2, pixels };
}
