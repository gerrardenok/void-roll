import { LEVELS_PER_WORLD, MAX_STARS, WORLDS } from '@void-roll/level-generator';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Button } from '../components/Button';
import { BallPreview, Icon } from '../components/Icon';
import { T } from '../components/T';
import { game } from '../game/engine';
import { BIOME_KEYS, WORLD_ABOUT } from '../game/spec';
import { useTranslation } from '../i18n/translate';
import { totalStars, useProfile } from '../state/profile';
import { setSession, useSession } from '../state/session';
import { HAIRLINE, sp } from '../theme/metrics';
import { FREE_PATTERNS, PATTERNS, UI } from '../theme/palette';
import { useColors } from '../theme/useColors';
import { rankKey } from './ranks';

/** The reward for a finished location. */
export function UnlockScreen() {
  const { t } = useTranslation();
  const { hot } = useColors();
  const world = useSession((s) => s.finishedWorld);
  const stars = useProfile(totalStars);
  const next = WORLDS[world];
  const first = world * LEVELS_PER_WORLD + 1;
  const name = next === undefined ? '' : t(BIOME_KEYS[next]);
  const about =
    next === undefined
      ? t('unlock.allDone', stars, MAX_STARS)
      : `${t(WORLD_ABOUT[world]!)} ${t('unlock.levelsOpen', first, first + LEVELS_PER_WORLD - 1)}`;
  const enter = (): void => {
    if (next !== undefined) {
      void game.enterWorld(world);
      return;
    }
    setSession({ mode: 'free' });
    game.open('mode');
  };
  return (
    <View style={styles.column}>
      <T bold size={15} color={hot}>
        {t('unlock.achievement', world)}
      </T>
      <T bold size={38} numberOfLines={2} adjustsFontSizeToFit>
        {next === undefined ? t('unlock.voidIsYours') : t('unlock.opened', name)}
      </T>
      <T size={15}>{about}</T>
      {world > 0 && <Prize pattern={FREE_PATTERNS + world - 1} />}
      <Button
        kind="primary"
        size={18}
        title={next === undefined ? t('mode.free') : t('unlock.enter', name)}
        effect="start"
        onPress={enter}
        style={styles.enter}
      >
        <Icon name="play" color={UI.black} />
      </Button>
      <Button title={t('action.allLevels')} onPress={() => game.open('mode')}>
        <Icon name="grid" />
      </Button>
    </View>
  );
}

function Prize({ pattern }: { pattern: number }) {
  const { t } = useTranslation();
  const level = useProfile((s) => s.records.level);
  const setSkin = useProfile((s) => s.setSkin);
  const [worn, setWorn] = useState(false);
  return (
    <View style={styles.prize}>
      <BallPreview pattern={pattern} size={64} />
      <View style={styles.grow}>
        <T size={13} dim>
          {t('unlock.reward')}
        </T>
        <T bold size={17}>
          {t('unlock.ball', t(PATTERNS[pattern]!))}
        </T>
        <T size={13}>{t('unlock.rank', t(rankKey(level)))}</T>
      </View>
      <Button
        size={13}
        title={t(worn ? 'unlock.wearing' : 'unlock.wear')}
        disabled={worn}
        onPress={() => {
          setSkin({ pattern });
          setWorn(true);
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  grow: { flex: 1 },
  column: { gap: sp(8) },
  prize: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: sp(12),
    paddingHorizontal: sp(12),
    paddingVertical: sp(10),
    borderWidth: HAIRLINE,
    borderColor: UI.line,
    borderRadius: 3,
  },
  enter: { minHeight: sp(64) },
});
