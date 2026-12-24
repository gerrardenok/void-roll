import type { ReactNode } from 'react';
import { StyleSheet, Text } from 'react-native';
import type { StyleProp, TextProps, TextStyle } from 'react-native';
import { LANGUAGES } from '../i18n/languages';
import type { Language } from '../i18n/languages';
import { useTranslation } from '../i18n/translate';
import { FONTS } from '../theme/fonts';
import { MAX_FONT_SCALE, sp } from '../theme/metrics';
import { UI } from '../theme/palette';
import { useColors } from '../theme/useColors';

interface Props extends Omit<TextProps, 'style'> {
  children: ReactNode;
  size?: number;
  bold?: boolean;
  dim?: boolean;
  color?: string;
  center?: boolean;
  /** Text at the far side of a row. */
  end?: boolean;
  /** Logos, bars and numbers that never turn around. */
  ltr?: boolean;
  /** The language of the text when it is not the one of the interface. */
  language?: Language;
  style?: StyleProp<TextStyle>;
}

/** React Native swaps left and right itself when the layout goes from right to left. */
function alignment(center?: boolean, end?: boolean): TextStyle['textAlign'] {
  if (center) return 'center';
  return end ? 'right' : 'left';
}

/** Text of the game: the right font for the language, size and direction. */
export function T({
  children,
  size = 14,
  bold = false,
  dim = false,
  color,
  center,
  end,
  ltr = false,
  language,
  style,
  ...rest
}: Props) {
  const translation = useTranslation();
  const { ink } = useColors();
  const { rtl, font } = LANGUAGES[language ?? translation.language];
  const family = FONTS[ltr ? 'main' : font];
  return (
    <Text
      maxFontSizeMultiplier={MAX_FONT_SCALE}
      {...rest}
      style={[
        styles.text,
        {
          fontFamily: bold ? family.bold : family.regular,
          fontSize: sp(size),
          lineHeight: sp(size * (size > 24 ? 1.15 : 1.38)),
          color: color ?? (dim ? UI.dim : ink),
          textAlign: alignment(center, end),
          writingDirection: rtl && !ltr ? 'rtl' : 'ltr',
        },
        style,
      ]}
    >
      {children}
    </Text>
  );
}

const styles = StyleSheet.create({ text: { includeFontPadding: false } });
