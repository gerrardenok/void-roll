import { Skia } from '@shopify/react-native-skia';
import type { SkTypeface } from '@shopify/react-native-skia';
import { Image } from 'react-native';
import gameFont from '../../assets/fonts/JetBrainsMono-ExtraBold.ttf';

/** The names work on both platforms because the files are called like the fonts inside. */
export const FONTS = {
  /** Latin and Cyrillic. */
  main: { regular: 'JetBrainsMono-Regular', bold: 'JetBrainsMono-ExtraBold' },
  arabic: { regular: 'IBMPlexSansArabic-Regular', bold: 'IBMPlexSansArabic-Bold' },
  georgian: { regular: 'NotoSansGeorgian-Regular', bold: 'NotoSansGeorgian-Bold' },
} as const;
export type FontFamily = keyof typeof FONTS;

let typeface: SkTypeface | null = null;

/** The same font for everything that is drawn with characters. */
export async function loadTypeface(): Promise<SkTypeface> {
  if (typeface) return typeface;
  const source = Image.resolveAssetSource(gameFont);
  if (!source) throw new Error('The font of the game is missing');
  const data = await Skia.Data.fromURI(source.uri);
  typeface = Skia.Typeface.MakeFreeTypeFaceFromData(data);
  if (!typeface) throw new Error('The font of the game is broken');
  return typeface;
}

export function getTypeface(): SkTypeface {
  if (!typeface) throw new Error('The font of the game is not loaded yet');
  return typeface;
}
