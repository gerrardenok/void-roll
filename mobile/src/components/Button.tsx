import type { ReactNode } from 'react';
import { Pressable, StyleSheet } from 'react-native';
import type { StyleProp, ViewStyle } from 'react-native';
import { sound } from '../audio/director';
import type { EffectName } from '../audio/effects';
import { HAIRLINE, sp, TOUCH } from '../theme/metrics';
import { UI } from '../theme/palette';
import { useColors } from '../theme/useColors';
import { T } from './T';

export type ButtonKind = 'plain' | 'primary' | 'accent' | 'bare';

interface Props {
  onPress: () => void;
  children?: ReactNode;
  /** Text of the button; children can add an icon in front of it. */
  title?: string;
  kind?: ButtonKind;
  /** Chosen in a group. */
  selected?: boolean;
  disabled?: boolean;
  size?: number;
  bold?: boolean;
  label?: string;
  /** null when the press makes its own sound. */
  effect?: EffectName | null;
  testID?: string;
  style?: StyleProp<ViewStyle>;
}

export function Button({
  onPress,
  children,
  title,
  kind = 'plain',
  selected,
  disabled = false,
  size = 14,
  bold = false,
  label,
  effect = 'tap',
  testID,
  style,
}: Props) {
  const { ink, hot } = useColors();
  const filled = kind === 'primary' || selected === true;
  const background = (pressed: boolean): string => {
    if (kind === 'bare') return 'transparent';
    if (filled) return pressed && kind === 'primary' ? hot : ink;
    return UI.black;
  };
  const border = (pressed: boolean): string => {
    if (kind === 'bare') return 'transparent';
    if (kind === 'accent') return hot;
    return filled || pressed ? ink : UI.line;
  };
  const textColor = (): string => {
    if (filled) return UI.black;
    return kind === 'accent' ? hot : ink;
  };
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label ?? title}
      accessibilityState={{ disabled, ...(selected !== undefined && { selected }) }}
      disabled={disabled}
      testID={testID}
      onPress={() => {
        if (effect) sound.play(effect);
        onPress();
      }}
      style={({ pressed }) => [
        styles.button,
        { backgroundColor: background(pressed), borderColor: border(pressed) },
        disabled && styles.disabled,
        style,
      ]}
    >
      {children}
      {title !== undefined && (
        <T
          size={size}
          bold={bold || kind === 'primary' || kind === 'accent'}
          color={textColor()}
          center
          numberOfLines={2}
          style={styles.title}
        >
          {title}
        </T>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: {
    minHeight: TOUCH,
    borderWidth: HAIRLINE,
    borderRadius: 3,
    paddingHorizontal: sp(10),
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: sp(12),
  },
  disabled: { opacity: 0.38 },
  title: { flexShrink: 1 },
});
