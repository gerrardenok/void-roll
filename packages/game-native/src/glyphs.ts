/** Characters of the atlas. Keep in step with kGlyphs in cpp/Glyphs.h. */
export const GLYPHS = ' .\'`:,;-~_=+*^"!|/\\<>()[]{}ilcoxsevnzaXYZOQ0KNMW#%&@$8B';

/** Characters used for shades, from which the most fitting one is picked. */
const SHADES = " .':-=+*coxeaXO0KNM%#&@$8B";

/**
 * Picks a glyph for every brightness by how much of its cell each one really covers,
 * so the tones are even with any font. `coverage` has a value from 0 to 1 per glyph.
 */
export function brightnessGlyphs(coverage: readonly number[]): Uint8Array {
  const ramp = Array.from(SHADES, (c) => GLYPHS.indexOf(c));
  const densest = Math.max(...ramp.map((g) => coverage[g]!));
  return Uint8Array.from({ length: 256 }, (_, level) => {
    const wanted = (level / 255) ** 0.9 * densest;
    const error = (glyph: number): number => Math.abs(coverage[glyph]! - wanted);
    return ramp.reduce((best, glyph) => (error(glyph) < error(best) ? glyph : best), ramp[0]!);
  });
}

/** Set in the glyph byte when the character was chosen on purpose, not by brightness. */
export const DRAWN_GLYPH_FLAG = 0x80;
/** Size of the still ball in characters. Keep in step with cpp/BallPattern.h. */
export const BALL_PREVIEW = { columns: 17, rows: 11 } as const;
/** Height of a cell to its width. Taller cells leave dark lines between the rows, like an old TV. */
export const CELL_ASPECT = 1.35;
/** Points of the detailed picture across and down one character. Keep in step with kDetail in cpp/AsciiRenderer.h. */
export const DETAIL = 3;
