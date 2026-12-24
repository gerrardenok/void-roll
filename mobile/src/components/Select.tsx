import type { ReactNode } from 'react';
import { useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { sound } from '../audio/director';
import { useTranslation } from '../i18n/translate';
import { HAIRLINE, sp, TOUCH } from '../theme/metrics';
import { UI } from '../theme/palette';
import { useColors } from '../theme/useColors';
import { Button } from './Button';
import { T } from './T';

interface Props<V extends string> {
  options: readonly V[];
  value: V;
  onChange: (value: V) => void;
  label: string;
  titleOf: (value: V) => string;
  /** The text of an option, black on the chosen one. */
  renderTitle: (value: V, color: string) => ReactNode;
  testID: string;
}

/** A field that opens a list. Unlike a row of buttons it has room for any number of options. */
export function Select<V extends string>({
  options,
  value,
  onChange,
  label,
  titleOf,
  renderTitle,
  testID,
}: Props<V>) {
  const { t, rtl } = useTranslation();
  const { ink } = useColors();
  const [open, setOpen] = useState(false);
  const close = (): void => setOpen(false);
  return (
    <>
      <Button
        label={`${label}: ${titleOf(value)}`}
        testID={testID}
        onPress={() => setOpen(true)}
        style={styles.field}
      >
        {renderTitle(value, ink)}
        <T ltr>▼</T>
      </Button>
      <Modal
        visible={open}
        transparent
        animationType="fade"
        statusBarTranslucent
        navigationBarTranslucent
        onRequestClose={close}
      >
        <View style={[styles.place, { direction: rtl ? 'rtl' : 'ltr' }]}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t('common.back')}
            onPress={close}
            style={styles.shade}
          />
          <ScrollView style={styles.list} alwaysBounceVertical={false}>
            {options.map((option) => {
              const selected = option === value;
              return (
                <Pressable
                  key={option}
                  accessibilityRole="button"
                  accessibilityLabel={titleOf(option)}
                  accessibilityState={{ selected }}
                  testID={`${testID}-${option}`}
                  onPress={() => {
                    sound.play('tap');
                    onChange(option);
                    close();
                  }}
                  style={[styles.option, selected && { backgroundColor: ink }]}
                >
                  {renderTitle(option, selected ? UI.black : ink)}
                </Pressable>
              );
            })}
          </ScrollView>
        </View>
      </Modal>
    </>
  );
}

const styles = StyleSheet.create({
  field: { justifyContent: 'space-between', paddingHorizontal: sp(14), marginBottom: sp(12) },
  place: { flex: 1, justifyContent: 'center', padding: sp(24) },
  shade: { ...StyleSheet.absoluteFill, backgroundColor: '#000000b3' },
  list: {
    flexGrow: 0,
    maxHeight: '70%',
    borderWidth: HAIRLINE,
    borderColor: UI.line,
    borderRadius: 3,
    backgroundColor: UI.black,
  },
  option: { minHeight: TOUCH + sp(6), justifyContent: 'center', paddingHorizontal: sp(16) },
});
