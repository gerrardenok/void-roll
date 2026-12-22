import { Pressable, StyleSheet, View } from 'react-native';
import { sound } from '../../audio/director';
import { Button } from '../../components/Button';
import { T } from '../../components/T';
import { HAIRLINE, sp, TOUCH } from '../../theme/metrics';
import { UI } from '../../theme/palette';
import { useColors } from '../../theme/useColors';

interface Action {
  sign: string;
  label: string;
  selected?: boolean;
  onPress: () => void;
}

interface Props {
  name: string;
  text: string;
  details?: string;
  tag?: string;
  selected: boolean;
  onPress: () => void;
  actions: readonly Action[];
}

export function PathRow({ name, text, details, tag, selected, onPress, actions }: Props) {
  const { ink, hot } = useColors();
  const dim = selected ? '#333333' : UI.dim;
  return (
    <View style={styles.row}>
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ selected }}
        onPress={() => {
          sound.play('tap');
          onPress();
        }}
        style={[styles.main, selected && { backgroundColor: ink, borderColor: ink }]}
      >
        <T bold color={selected ? UI.black : ink} numberOfLines={1}>
          {name}
        </T>
        <T size={13} color={dim}>
          {text}
        </T>
        {details !== undefined && (
          <T size={13} color={dim}>
            {details}
          </T>
        )}
        {tag !== undefined && (
          <T size={13} bold color={selected ? UI.black : hot}>
            {tag}
          </T>
        )}
      </Pressable>
      {actions.map((action) => (
        <Button
          key={action.sign}
          size={18}
          title={action.sign}
          label={action.label}
          selected={action.selected}
          onPress={action.onPress}
          style={styles.action}
        />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', gap: sp(5), marginBottom: sp(5) },
  main: {
    flex: 1,
    justifyContent: 'center',
    minHeight: sp(52),
    paddingHorizontal: sp(10),
    paddingVertical: sp(5),
    borderWidth: HAIRLINE,
    borderColor: UI.line,
    borderRadius: 3,
    backgroundColor: UI.black,
  },
  action: { width: TOUCH, paddingHorizontal: 0 },
});
