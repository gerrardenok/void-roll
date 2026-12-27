import { useEffect, useState } from 'react';
import { Animated, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Button } from '../components/Button';
import { T } from '../components/T';
import { AUTHOR } from '../config/app';
import { goBack } from '../game/flow';
import { useTranslation } from '../i18n/translate';
import { sp } from '../theme/metrics';
import { UI } from '../theme/palette';

const GOLD = '#ffd873';

/** The New Year letter: a dressed tree in the snow, and the greeting below it. */
export function GreetingScreen() {
  const { t } = useTranslation();
  const { top, bottom } = useSafeAreaInsets();
  const curtain = useState(() => new Animated.Value(1))[0];
  useEffect(() => {
    // The scene behind changes at once, so it opens from the dark.
    const animation = Animated.timing(curtain, {
      toValue: 0,
      duration: 500,
      useNativeDriver: true,
    });
    animation.start();
    return () => animation.stop();
  }, [curtain]);
  return (
    <View
      testID="greeting"
      accessibilityViewIsModal
      style={[styles.screen, { paddingTop: top, paddingBottom: Math.max(sp(16), bottom) }]}
    >
      <View style={styles.letter}>
        <ScrollView style={styles.text} alwaysBounceVertical={false}>
          <T bold size={22} accessibilityRole="header">
            {t('greeting.title')}
          </T>
          <T size={15} style={styles.paragraph}>
            {t('greeting.text')}
          </T>
          <T ltr end size={15} color={GOLD} style={styles.paragraph}>
            {AUTHOR}
          </T>
        </ScrollView>
        <Button
          kind="primary"
          size={17}
          title={t('greeting.thanks')}
          testID="greeting-close"
          effect="back"
          onPress={goBack}
          style={styles.close}
        />
      </View>
      <Animated.View pointerEvents="none" style={[styles.curtain, { opacity: curtain }]} />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    ...StyleSheet.absoluteFill,
    justifyContent: 'flex-end',
    paddingHorizontal: sp(16),
  },
  letter: {
    maxHeight: '70%',
    padding: sp(18),
    gap: sp(16),
    borderWidth: 1,
    borderColor: `${GOLD}66`,
    borderRadius: sp(10),
    backgroundColor: '#0b0e18f2',
  },
  text: { flexGrow: 0, flexShrink: 1 },
  paragraph: { marginTop: sp(12) },
  close: { minHeight: sp(54) },
  curtain: { ...StyleSheet.absoluteFill, backgroundColor: UI.background },
});
