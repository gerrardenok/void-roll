import { LEVEL_COUNT } from '@void-roll/level-generator';
import { Pressable, StyleSheet, View } from 'react-native';
import { Button } from '../components/Button';
import { Icon } from '../components/Icon';
import { T } from '../components/T';
import { APP_VERSION } from '../config/app';
import { game } from '../game/engine';
import { exitGame } from '../game/flow';
import { useTranslation } from '../i18n/translate';
import type { TranslationKey } from '../i18n/translate';
import type { IconName } from '../render/iconShapes';
import { totalStars, useProfile } from '../state/profile';
import { setSession } from '../state/session';
import type { Screen } from '../state/session';
import type { GameMode } from '../state/types';
import { sp } from '../theme/metrics';
import { UI } from '../theme/palette';
import { useColors } from '../theme/useColors';
import { rankKey } from './ranks';

interface BigButtonProps {
  title: string;
  text?: string;
  first?: boolean;
  testID?: string;
  onPress: () => void;
}

export function BigButton({ title, text, first = false, testID, onPress }: BigButtonProps) {
  const { ink } = useColors();
  return (
    <Button
      kind={first ? 'primary' : 'plain'}
      label={text ? `${title}. ${text}` : title}
      testID={testID}
      onPress={onPress}
      style={styles.big}
    >
      <T bold size={19} color={first ? UI.black : ink}>
        {title}
      </T>
      {text !== undefined && (
        <T size={13} end color={first ? '#333333' : UI.dim} style={styles.bigText}>
          {text}
        </T>
      )}
    </Button>
  );
}

const SECTIONS: readonly [Screen, IconName, TranslationKey][] = [
  ['customize', 'ball', 'menu.customize'],
  ['board', 'cup', 'menu.leaderboard'],
  ['settings', 'gear', 'menu.settings'],
];

const openMode = (mode: GameMode): void => {
  setSession({ mode });
  game.open('mode');
};
const openScreen = (screen: Screen): void => {
  setSession({ returnTo: 'home', wantMore: 'something' });
  game.open(screen);
};

export function HomeScreen() {
  const { t, comma } = useTranslation();
  const { ink } = useColors();
  const profile = useProfile();
  const { nickname, records } = profile;
  const stars = totalStars(profile);
  const levels = t('unit.count', records.level, LEVEL_COUNT) + (stars ? `${comma}★${stars}` : '');
  const best =
    records.free === null ? t('home.howFar') : t('home.best', t('unit.metres', records.free));
  return (
    <View>
      <Pressable
        accessibilityRole="button"
        testID="edit-nickname"
        onPress={() => openScreen('who')}
        style={styles.player}
      >
        <T dim style={styles.grow} numberOfLines={1}>
          {`${t('home.rollingAs')} `}
          <T bold color={ink}>
            {nickname}
          </T>
          <T size={13} dim>{`  ${t(rankKey(records.level))}`}</T>
        </T>
        <T dim style={styles.link}>
          {t('common.edit')}
        </T>
      </Pressable>
      <BigButton
        first
        title={t('mode.free')}
        text={best}
        testID="mode-free"
        onPress={() => openMode('free')}
      />
      <BigButton
        title={t('mode.levels')}
        text={levels}
        testID="mode-level"
        onPress={() => openMode('level')}
      />
      <BigButton
        title={t('mode.path')}
        text={t('home.drawRoad')}
        testID="mode-path"
        onPress={() => openMode('path')}
      />
      <View style={styles.row}>
        {SECTIONS.map(([screen, icon, title]) => (
          <Button
            key={screen}
            label={t(title)}
            testID={`open-${screen}`}
            onPress={() => openScreen(screen)}
            style={styles.section}
          >
            <View style={styles.sectionIcon}>
              <Icon name={icon} />
            </View>
            <T size={12.5} center numberOfLines={1} adjustsFontSizeToFit>
              {t(title)}
            </T>
          </Button>
        ))}
      </View>
      <View style={styles.row}>
        <Button
          title={t('menu.howToPlay')}
          testID="how-to-play"
          onPress={() => void game.startTutorial()}
          style={styles.grow}
        />
        <Button title={t('common.exit')} effect="back" onPress={exitGame} style={styles.grow}>
          <Icon name="exit" />
        </Button>
      </View>
      <View style={styles.foot}>
        <T ltr size={13} dim>{`v${APP_VERSION}`}</T>
        <Button
          kind="bare"
          size={13}
          title={t('menu.about')}
          testID="open-about"
          onPress={() => openScreen('about')}
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  grow: { flex: 1 },
  player: { flexDirection: 'row', alignItems: 'center', minHeight: 44, gap: sp(10) },
  link: { textDecorationLine: 'underline' },
  big: {
    minHeight: sp(62),
    paddingHorizontal: sp(16),
    marginBottom: sp(8),
    justifyContent: 'space-between',
  },
  bigText: { flex: 1 },
  row: { flexDirection: 'row', gap: sp(8), marginBottom: sp(8) },
  section: {
    flex: 1,
    flexDirection: 'column',
    minHeight: sp(78),
    paddingHorizontal: sp(4),
    gap: sp(4),
  },
  sectionIcon: { height: sp(42), justifyContent: 'center' },
  foot: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
});
