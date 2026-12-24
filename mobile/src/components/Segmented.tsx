import { ScrollView, StyleSheet, View } from 'react-native';
import { sp } from '../theme/metrics';
import { Button } from './Button';

export interface Option<V> {
  value: V;
  title: string;
  disabled?: boolean;
  testID?: string;
}

interface Props<V> {
  options: readonly Option<V>[];
  /** null when nothing is chosen. */
  value: V | null;
  onChange: (value: V) => void;
  label?: string;
  silent?: boolean;
}

/** A row where one of a few choices is on. */
export function Segmented<V>({ options, value, onChange, label }: Props<V>) {
  return (
    <View style={styles.row} accessibilityLabel={label}>
      {options.map((option, i) => (
        <Button
          key={String(option.value)}
          title={option.title}
          selected={option.value === value}
          disabled={option.disabled}
          testID={option.testID}
          onPress={() => onChange(option.value)}
          style={[styles.segment, i > 0 && styles.joined]}
        />
      ))}
    </View>
  );
}

/** The same for many choices: the row scrolls. */
export function ChipRow<V>({ options, value, onChange, label, silent = false }: Props<V>) {
  return (
    <ScrollView
      horizontal
      accessibilityLabel={label}
      showsHorizontalScrollIndicator={false}
      style={styles.scroll}
      contentContainerStyle={styles.chips}
    >
      {options.map((option) => (
        <Button
          key={String(option.value)}
          title={option.title}
          size={13}
          selected={option.value === value}
          disabled={option.disabled}
          testID={option.testID}
          effect={silent ? null : 'tap'}
          onPress={() => onChange(option.value)}
        />
      ))}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', marginBottom: sp(12) },
  segment: { flex: 1, borderRadius: 0, paddingHorizontal: sp(4) },
  joined: { marginStart: -1 },
  scroll: { flexGrow: 0, marginBottom: sp(12) },
  chips: { gap: sp(6) },
});
