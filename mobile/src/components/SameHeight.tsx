import { useState } from 'react';
import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';

interface Props {
  children: ReactNode;
  /** What else can stand here: the other tabs or a longer text. */
  others: readonly ReactNode[];
}

/** Takes the place of the tallest variant, so the panel does not jump between tabs. */
export function SameHeight({ children, others }: Props) {
  const [heights, setHeights] = useState<Readonly<Record<number, number>>>({});
  return (
    <View style={{ minHeight: Math.max(0, ...Object.values(heights)) }}>
      {children}
      <View
        pointerEvents="none"
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
        style={styles.hidden}
      >
        {others.map((other, i) => (
          <View
            key={i}
            style={styles.variant}
            onLayout={({ nativeEvent }) => {
              const { height } = nativeEvent.layout;
              setHeights((all) => (all[i] === height ? all : { ...all, [i]: height }));
            }}
          >
            {other}
          </View>
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  hidden: { position: 'absolute', top: 0, left: 0, right: 0, opacity: 0 },
  variant: { position: 'absolute', top: 0, left: 0, right: 0 },
});
