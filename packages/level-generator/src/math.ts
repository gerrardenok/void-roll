export const clamp = (value: number, low: number, high: number): number =>
  Math.min(Math.max(value, low), high);

export const mix = (from: number, to: number, share: number): number => from + (to - from) * share;

export const smoothstep = (from: number, to: number, value: number): number => {
  const t = clamp((value - from) / (to - from), 0, 1);
  return t * t * (3 - 2 * t);
};

/** Brings an angle into the range from -PI to PI. */
export const wrapAngle = (angle: number): number => Math.atan2(Math.sin(angle), Math.cos(angle));
