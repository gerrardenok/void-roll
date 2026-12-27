import { StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Button } from '../components/Button';
import { Logo } from '../components/Logo';
import { T } from '../components/T';
import { APP_VERSION } from '../config/app';
import { enter } from '../game/flow';
import { useTranslation } from '../i18n/translate';
import { useSession } from '../state/session';
import { sp } from '../theme/metrics';

export function BootScreen() {
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const { progress, text, ready } = useSession((s) => s.loading);
  const percent = Math.round(progress * 100);
  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="box-none">
      <View style={[styles.logo, { top: insets.top + sp(64) }]}>
        <Logo size={50} />
      </View>
      <View style={[styles.foot, { bottom: insets.bottom + sp(36) }]}>
        {ready ? (
          <Button
            kind="primary"
            size={18}
            title={t('boot.start')}
            testID="enter"
            effect={null}
            onPress={enter}
            style={styles.start}
          />
        ) : (
          <View
            accessible
            accessibilityRole="progressbar"
            accessibilityLabel={t('boot.loading')}
            accessibilityValue={{ min: 0, max: 100, now: percent }}
          >
            <T bold ltr center size={34}>{`${percent}%`}</T>
            <T dim center>
              {text}
            </T>
          </View>
        )}
        <T ltr dim center>{`v${APP_VERSION}`}</T>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  logo: { position: 'absolute', left: 0, right: 0, alignItems: 'center' },
  foot: { position: 'absolute', left: sp(24), right: sp(24), gap: sp(14) },
  start: { minHeight: sp(64) },
});
