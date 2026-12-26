import { DETAIL } from '@void-roll/game-native';

/**
 * Turns the grid of characters into a picture. A pixel of the grid texture is one
 * character: glyph, brightness, color and material, see AsciiRenderer.h. The detail is the same
 * view in small points, with the depth instead of the glyph. The palette has a column for every
 * material: the color of the characters above, the color behind them below.
 * See the relief in scenePalette.ts.
 *
 * Far away only the points are seen, so things grow smoothly there. Nearer the characters
 * appear, small at first, and get larger towards the camera. The atlas has a row for every size.
 * The ball is always made of characters.
 */
export const GRID_SOURCE = `
uniform shader atlas;
uniform shader grid;
uniform shader detail;
uniform shader palette;
uniform float2 cell;
uniform float rush;
uniform float3 danger;
uniform float3 ball;

float byteOf(float value) {
  return floor(value * 255.0 + 0.5);
}

float4 pointAt(float2 position) {
  return detail.eval(floor(position * ${DETAIL}.0 / cell) + 0.5);
}

float3 inkOf(float4 data, float3 ink) {
  float tint = byteOf(data.b);
  return tint < 128.0
    ? mix(ink, danger, tint / 127.0)
    : mix(ink, ball, (tint - 128.0) / 127.0);
}

float shapeOf(float glyphByte, float2 inside, float scale, float row) {
  float glyph = byteOf(glyphByte);
  glyph -= step(128.0, glyph) * 128.0;
  return atlas.eval(float2(glyph * cell.x * scale, row * cell.y) + inside).a;
}

// Characters of one size. They belong to the thing under their middle and do not leave it.
float layer(float2 position, float material, float scale, float row, float4 band) {
  float2 size = cell * scale;
  float2 corner = floor(position / size) * size;
  float2 middle = corner + size * 0.5;
  float depth = byteOf(pointAt(middle).r) / 4.0;
  float share = smoothstep(band.x, band.y, depth) * (1.0 - smoothstep(band.z, band.w, depth));
  if (share <= 0.0) return 0.0;
  float4 data = grid.eval(floor(middle / cell) + 0.5);
  if (byteOf(data.a) != material) return 0.0;
  return share * shapeOf(data.r, position - corner, scale, row);
}

half4 main(float2 position) {
  float2 place = floor(position / cell);
  float4 data = grid.eval(place + 0.5);
  float part = mod(byteOf(data.a), 8.0);
  float4 spot = part == 6.0 ? data : pointAt(position);
  float material = byteOf(spot.a);
  float4 ink = palette.eval(float2(material + 0.5, 0.5));
  float4 fill = palette.eval(float2(material + 0.5, 1.5));
  float light = spot.g;
  float glow = light * fill.a;
  float3 color = mix(fill.rgb, inkOf(spot, ink.rgb), glow);
  if (part >= 6.0) {
    // The ball, or a single star or splinter over the picture.
    float4 own = palette.eval(float2(byteOf(data.a) + 0.5, 0.5));
    float shape = shapeOf(data.r, position - place * cell, 1.0, 0.0);
    color = mix(color, inkOf(data, own.rgb), shape * (0.2 + 0.8 * data.g));
  } else {
    float shape = layer(position, material, 0.5, 3.0, float4(8.0, 12.0, 16.0, 30.0))
      + layer(position, material, 1.0, 0.0, float4(3.4, 4.6, 8.0, 12.0))
      + layer(position, material, 2.0, 1.0, float4(-2.0, -1.0, 3.4, 4.6));
    // The characters get quieter at speed.
    float strength = ink.a * (1.0 - 0.6 * rush) * (0.2 + 0.8 * light);
    color = mix(color, inkOf(spot, ink.rgb), shape * strength);
  }
  return half4(half3(color), 1.0);
}`;
