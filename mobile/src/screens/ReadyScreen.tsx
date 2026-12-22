import { View } from 'react-native';
import { T } from '../components/T';
import { game } from '../game/engine';
import { useTranslation } from '../i18n/translate';
import { useProfile } from '../state/profile';
import { setSession } from '../state/session';
import type { GameMode } from '../state/types';
import { sp } from '../theme/metrics';
import { BigButton } from './HomeScreen';

const openMode = (mode: GameMode): void => {
  setSession({ mode });
  game.open('mode');
};

/** After the tutorial. */
export function ReadyScreen() {
  const { t } = useTranslation();
  const controls = useProfile((s) => s.controls);
  return (
    <View>
      <T bold size={34}>
        {t('tutorial.ready')}
      </T>
      <T style={{ marginBottom: sp(12) }}>{t('tutorial.readyText')}</T>
      {controls !== 'buttons' && (
        <T size={13} dim style={{ marginBottom: sp(12) }}>
          {t('tutorial.buttonsTip')}
        </T>
      )}
      <BigButton first title={t('mode.free')} onPress={() => openMode('free')} />
      <BigButton title={t('mode.levels')} onPress={() => openMode('level')} />
      <BigButton title={t('common.menu')} testID="ready-menu" onPress={() => game.open('home')} />
    </View>
  );
}
