import { StyleSheet, TextInput } from 'react-native';
import type { TextInputProps } from 'react-native';
import { useTranslation } from '../i18n/translate';
import { FONTS } from '../theme/fonts';
import { HAIRLINE, MAX_FONT_SCALE, sp, TOUCH } from '../theme/metrics';
import { UI } from '../theme/palette';
import { useColors } from '../theme/useColors';

export function TextField({ style, ...props }: TextInputProps) {
  const { rtl } = useTranslation();
  const { ink } = useColors();
  return (
    <TextInput
      autoCorrect={false}
      spellCheck={false}
      autoCapitalize="none"
      placeholderTextColor={UI.dim}
      selectionColor={ink}
      keyboardAppearance="dark"
      maxFontSizeMultiplier={MAX_FONT_SCALE}
      {...props}
      style={[styles.input, { color: ink, textAlign: rtl ? 'right' : 'left' }, style]}
    />
  );
}

const styles = StyleSheet.create({
  input: {
    minHeight: TOUCH,
    borderWidth: HAIRLINE,
    borderColor: UI.line,
    borderRadius: 3,
    backgroundColor: UI.black,
    paddingHorizontal: sp(10),
    paddingVertical: 0,
    fontFamily: FONTS.main.regular,
    fontSize: sp(16),
  },
});
