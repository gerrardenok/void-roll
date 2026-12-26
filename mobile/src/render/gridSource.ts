/**
 * Turns the grid of characters into a picture. A pixel of the grid texture is one
 * character: glyph, brightness, color and material, see AsciiRenderer.h. The palette has
 * a column for every material: the color of the characters above, the color behind them below.
 * See the relief in scenePalette.ts.
 */
export const GRID_SOURCE = `
uniform shader atlas;
uniform shader grid;
uniform shader palette;
uniform float2 cell;
uniform float rush;
uniform float3 danger;
uniform float3 ball;

half4 main(float2 position) {
  float2 place = floor(position / cell);
  float4 data = grid.eval(place + 0.5);
  float glyph = floor(data.r * 255.0 + 0.5);
  glyph -= step(128.0, glyph) * 128.0;
  float light = data.g;
  float tint = floor(data.b * 255.0 + 0.5);
  float material = floor(data.a * 255.0 + 0.5);
  float4 ink = palette.eval(float2(material + 0.5, 0.5));
  float4 fill = palette.eval(float2(material + 0.5, 1.5));
  float3 color = tint < 128.0
    ? mix(ink.rgb, danger, tint / 127.0)
    : mix(ink.rgb, ball, (tint - 128.0) / 127.0);
  float shape = atlas.eval(float2(glyph * cell.x, 0.0) + position - place * cell).a;
  // Quiet characters get even quieter at speed, clear ones stay.
  float relief = ink.a * (1.0 - 0.6 * rush * (1.0 - ink.a));
  float glow = light * fill.a;
  float strength = mix(0.04 + 0.2 * light, 0.2 + 0.8 * light, relief);
  float cover = glow + (1.0 - glow) * shape * strength;
  return half4(half3(mix(fill.rgb, color, cover)), 1.0);
}`;
