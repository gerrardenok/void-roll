/**
 * How the picture turns into characters, from the top of the screen to the bottom: fine points,
 * then small characters, then normal ones, and large ones at the camera. The shader and the
 * preview of game-native share these numbers. They were chosen by eye on a moving picture.
 */
export const GRID_LOOK = {
  /** Where the change begins and where only characters are left, shares of the screen height. */
  top: 0.6,
  bottom: 0.83,
  /** Large characters are fully there this much lower. */
  growth: 0.12,
  /** Sizes of the characters in cells. */
  small: 0.5,
  large: 3,
  /** The light that stays behind the characters, and the color behind them. */
  glow: 0.2,
  fill: 0.55,
  /** Below 1 makes dark places denser with characters. */
  density: 0.45,
  /** How much the characters change on their own, and how many times a second. */
  life: 0.6,
  beats: 2.5,
  /** The characters get quieter at full speed by this share. */
  calm: 0.35,
} as const;

/** Rows of the atlas: normal characters, large ones, small ones. Tops are in cells. */
export const ATLAS_SIZES = [
  { scale: 1, top: 0 },
  { scale: GRID_LOOK.large, top: 1 },
  { scale: GRID_LOOK.small, top: 1 + GRID_LOOK.large },
] as const;
