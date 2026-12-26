import { DETAIL } from '@void-roll/game-native';
import { ATLAS_SIZES, GRID_LOOK } from './gridLook';

/** A number the way the shader language wants it: always with a point. */
const f = (value: number): string => (Number.isInteger(value) ? `${value}.0` : String(value));
const [NORMAL, LARGE, SMALL] = ATLAS_SIZES;

/**
 * Turns the grid of characters into a picture. A pixel of the grid texture is one
 * character: glyph, brightness, color and material, see AsciiRenderer.h. The detail is the same
 * view in small points, with the depth instead of the glyph. The palette has a column for every
 * material: the color of the characters above, the color behind them below.
 * See the relief in scenePalette.ts. The shades hold a glyph for every brightness.
 *
 * The upper part of the screen shows only the points, so things far away grow smoothly. Lower
 * they turn into characters, small at first, and at the bottom only large characters are left.
 * The atlas has a row for every size. The ball is always made of characters.
 */
export const GRID_SOURCE = `
uniform shader atlas;
uniform shader grid;
uniform shader detail;
uniform shader palette;
uniform shader shades;
uniform float2 cell;
uniform float height;
uniform float rush;
uniform float time;
uniform float3 danger;
uniform float3 ball;

float byteOf(float value) {
  return floor(value * 255.0 + 0.5);
}

float4 pointAt(float2 position) {
  return detail.eval(floor(position * ${f(DETAIL)} / cell) + 0.5);
}

float hash(float2 p) {
  float3 q = fract(float3(p.x, p.y, p.x) * 0.1031);
  q += dot(q, q.yzx + 33.33);
  return fract((q.x + q.y) * q.z);
}

float3 inkOf(float4 data, float3 ink) {
  float tint = byteOf(data.b);
  return tint < 128.0
    ? mix(ink, danger, tint / 127.0)
    : mix(ink, ball, (tint - 128.0) / 127.0);
}

float shapeOf(float glyph, float2 inside, float scale, float row) {
  return atlas.eval(float2(glyph * cell.x * scale, row * cell.y) + inside).a;
}

// 0 is only points, 1 is only characters.
float progressAt(float y) {
  return clamp((y / height - ${f(GRID_LOOK.top)}) / ${f(GRID_LOOK.bottom - GRID_LOOK.top)}, 0.0, 1.0);
}

// How much the small, the normal and the large characters are seen at a height.
float3 sharesAt(float y) {
  float progress = progressAt(y);
  float normal = smoothstep(0.45, 0.75, progress);
  float large = clamp((y / height - ${f(GRID_LOOK.bottom)}) / ${f(GRID_LOOK.growth)}, 0.0, 1.0);
  return float3(smoothstep(0.0, 0.3, progress) * (1.0 - normal), normal * (1.0 - large), normal * large);
}

// Characters of one size: how much they cover here, and their light. They belong to the thing
// under their middle and do not leave it.
float2 layer(float2 position, float material, float scale, float row, float3 which) {
  float2 size = cell * scale;
  float2 place = floor(position / size);
  float2 corner = place * size;
  float2 middle = corner + size * 0.5;
  float share = dot(sharesAt(middle.y), which);
  if (share <= 0.0) return float2(0.0);
  float4 spot = pointAt(middle);
  // The sky far away stays as it is.
  if (byteOf(spot.a) != material || byteOf(spot.r) > 254.0) return float2(0.0);
  float light = pow(spot.g, ${f(GRID_LOOK.density)});
  // Every character changes in its own moment.
  float beat = floor(time * ${f(GRID_LOOK.beats)} + hash(place + 7.0));
  light = clamp(light + (hash(place + beat * 13.7) - 0.5) * ${f(0.3 * GRID_LOOK.life)}, 0.0, 1.0);
  float4 data = grid.eval(floor(middle / cell) + 0.5);
  float glyph = byteOf(data.r);
  // A character chosen on purpose stays, the others follow the light.
  if (glyph >= 128.0 && byteOf(data.a) == material) {
    glyph -= 128.0;
  } else {
    glyph = byteOf(shades.eval(float2(floor(light * 255.0) + 0.5, 0.5)).r);
  }
  return share * float2(shapeOf(glyph, position - corner, scale, row), light);
}

half4 main(float2 position) {
  float2 place = floor(position / cell);
  float4 data = grid.eval(place + 0.5);
  float part = mod(byteOf(data.a), 8.0);
  float4 spot = part == 6.0 ? data : pointAt(position);
  float material = byteOf(spot.a);
  float4 ink = palette.eval(float2(material + 0.5, 0.5));
  float4 fill = palette.eval(float2(material + 0.5, 1.5));
  float3 bright = inkOf(spot, ink.rgb);
  float glow = spot.g * fill.a;
  float3 color = mix(fill.rgb, bright, glow);
  if (part >= 6.0) {
    // The ball, or a single star or splinter over the picture.
    float4 own = palette.eval(float2(byteOf(data.a) + 0.5, 0.5));
    float glyph = mod(byteOf(data.r), 128.0);
    float shape = shapeOf(glyph, position - place * cell, 1.0, 0.0);
    color = mix(color, inkOf(data, own.rgb), shape * (0.2 + 0.8 * data.g));
  } else if (position.y + cell.y * ${f(GRID_LOOK.large)} > height * ${f(GRID_LOOK.top)}) {
    // The light behind the characters goes away, and they carry the picture alone.
    float progress = byteOf(spot.r) > 254.0 ? 0.0 : progressAt(position.y);
    float share = smoothstep(0.0, 1.0, progress);
    color = mix(
      fill.rgb * mix(1.0, ${f(GRID_LOOK.fill)}, share),
      bright,
      glow * mix(1.0, ${f(GRID_LOOK.glow)}, share)
    );
    float2 seen = layer(position, material, ${f(SMALL.scale)}, ${f(SMALL.top)}, float3(1.0, 0.0, 0.0))
      + layer(position, material, ${f(NORMAL.scale)}, ${f(NORMAL.top)}, float3(0.0, 1.0, 0.0))
      + layer(position, material, ${f(LARGE.scale)}, ${f(LARGE.top)}, float3(0.0, 0.0, 1.0));
    float strength = ink.a * (0.3 + 0.7 * seen.y) * (1.0 - ${f(GRID_LOOK.calm)} * rush);
    color = mix(color, bright, clamp(seen.x * strength, 0.0, 1.0));
  }
  return half4(half3(color), 1.0);
}`;
