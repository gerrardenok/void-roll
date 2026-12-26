import { Skia } from '@shopify/react-native-skia';
import { GRID_SOURCE } from './gridSource';

export function createGridEffect() {
  const effect = Skia.RuntimeEffect.Make(GRID_SOURCE);
  if (!effect) throw new Error('The grid shader does not compile');
  return effect;
}
