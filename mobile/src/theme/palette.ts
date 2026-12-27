import type { TranslationKey } from '../i18n/translate';

export const UI = {
  background: '#050505',
  black: '#000000',
  ink: '#f4f4f0',
  dim: '#a3a39d',
  line: '#4a4a46',
} as const;

export const BALL_COLORS = {
  white: '#f4f4f0',
  orange: '#ff7a3d',
  red: '#ff4a4a',
  pink: '#ff6fc0',
  violet: '#a67bff',
  blue: '#4f9dff',
  mint: '#3fe0a8',
  gold: '#ffcf40',
} as const;
export const DANGER_COLORS = {
  orange: '#ff6a3d',
  red: '#ff3b3b',
  pink: '#ff4fb0',
  violet: '#9d6bff',
  blue: '#3d93ff',
  cyan: '#28d8e8',
  lime: '#a4ef2e',
  yellow: '#ffd21f',
} as const;
export const WORLD_COLORS = {
  white: '#f4f4f0',
  ice: '#bfe0ff',
  mint: '#b8ffd2',
  lemon: '#fff3a0',
  amber: '#ffd08a',
  rose: '#ffc4d6',
  lilac: '#dccbff',
  ash: '#b4b4b0',
} as const;

export type BallColor = keyof typeof BALL_COLORS;
export type DangerColor = keyof typeof DANGER_COLORS;
export type WorldColor = keyof typeof WORLD_COLORS;

/** `locations` gives every location its own colors, `classic` has one color for the world. */
export const THEMES = ['locations', 'classic'] as const;
export type Theme = (typeof THEMES)[number];

export interface Skin {
  theme: Theme;
  pattern: number;
  ball: BallColor;
  danger: DangerColor;
  /** Only seen in the classic theme. */
  world: WorldColor;
}
export const DEFAULT_SKIN: Skin = {
  theme: 'locations',
  pattern: 2,
  ball: 'white',
  danger: 'orange',
  world: 'white',
};

/** The color of the interface and of the second half of the ball. */
export const worldColorOf = ({ theme, world }: Pick<Skin, 'theme' | 'world'>): string =>
  WORLD_COLORS[theme === 'classic' ? world : 'white'];

/** The order is shared with cpp/BallPattern.cpp. */
export const PATTERNS = [
  'pattern.classic',
  'pattern.beach',
  'pattern.stripes',
  'pattern.checker',
  'pattern.dots',
  'pattern.swirl',
  'pattern.eye',
  'pattern.grid',
  'pattern.planet',
  'pattern.smiley',
  'pattern.firs',
  'pattern.lava',
  'pattern.night',
  'pattern.waves',
  'pattern.star',
] as const satisfies readonly TranslationKey[];
/** The toy of the New Year. It comes with the holidays, so it is in no list. */
export const TOY_PATTERN = PATTERNS.length;
/** The last five patterns are rewards, one for each finished location. */
export const FREE_PATTERNS = 10;
/** The patterns to choose from, by their numbers: two rows, the second one is the rewards. */
export const SHOWN_PATTERNS: readonly number[] = [2, 5, 6, 7, 8, 10, 11, 12, 13, 14];

export type Rgb = [red: number, green: number, blue: number];

export const toRgb = (hex: string): Rgb => [
  Number.parseInt(hex.slice(1, 3), 16) / 255,
  Number.parseInt(hex.slice(3, 5), 16) / 255,
  Number.parseInt(hex.slice(5, 7), 16) / 255,
];

/** Colors this close cannot be told apart in a hurry. */
export function areColorsClose(first: string, second: string): boolean {
  const a = toRgb(first);
  const b = toRgb(second);
  return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) < 0.5;
}

/** Danger must never blend into the world, so a bad choice is replaced. */
export function fixSkin(skin: Skin): Skin {
  const world = worldColorOf(skin);
  if (!areColorsClose(DANGER_COLORS[skin.danger], world)) return skin;
  const names = Object.keys(DANGER_COLORS) as DangerColor[];
  const danger = names.find((name) => !areColorsClose(DANGER_COLORS[name], world));
  return { ...skin, danger: danger ?? DEFAULT_SKIN.danger };
}
