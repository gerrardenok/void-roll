import { Skia } from '@shopify/react-native-skia';

/**
 * Turns the grid of characters into a picture. A pixel of the grid texture is one
 * character: glyph, brightness and color, see AsciiRenderer.h.
 */
const SOURCE = `
uniform shader atlas;
uniform shader grid;
uniform float2 cell;
uniform float3 world;
uniform float3 danger;
uniform float3 ball;

half4 main(float2 position) {
  float2 place = floor(position / cell);
  half4 data = grid.eval(place + 0.5);
  float glyph = floor(data.r * 255.0 + 0.5);
  float drawn = step(128.0, glyph);
  glyph -= drawn * 128.0;
  float light = data.g;
  float tint = floor(data.b * 255.0 + 0.5);
  float3 color = tint < 128.0
    ? mix(world, danger, tint / 127.0)
    : mix(world, ball, (tint - 128.0) / 127.0);
  float shape = atlas.eval(float2(glyph * cell.x, 0.0) + position - place * cell).a;
  // Characters picked by brightness already carry a part of it in their weight.
  float strength = mix(0.373 + 0.627 * light, 0.275 + 0.725 * light, drawn);
  float3 result = color * (shape * strength + light * light * 0.2) + 0.012;
  return half4(half3(result), 1.0);
}`;

export function createGridEffect() {
  const effect = Skia.RuntimeEffect.Make(SOURCE);
  if (!effect) throw new Error('The grid shader does not compile');
  return effect;
}
