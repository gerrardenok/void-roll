import { Biome } from '@void-roll/level-generator';
import type { Tune } from '@void-roll/level-generator';
import { StyleSheet, View } from 'react-native';
import { sound } from '../../audio/director';
import { TUNE_KEYS } from '../../audio/music';
import { Button } from '../../components/Button';
import { Heading } from '../../components/layout';
import { ChipRow } from '../../components/Segmented';
import { T } from '../../components/T';
import { game } from '../../game/engine';
import { BIOME_KEYS } from '../../game/spec';
import { useTranslation } from '../../i18n/translate';
import { sceneryOf } from '../../state/profile';
import { showToast } from '../../state/session';
import type { PathStyle } from '../../state/types';
import { sp } from '../../theme/metrics';

const MAX_SCENERY = 3;

interface Props {
  value: PathStyle;
  onChange: (style: PathStyle) => void;
}

/** One to three sceneries and the music of a path. */
export function StyleEditor({ value, onChange }: Props) {
  const { t } = useTranslation();
  const scenery = sceneryOf(value);

  const toggle = (biome: Biome): void => {
    const chosen = scenery.includes(biome);
    if (chosen && scenery.length < 2) {
      showToast(t('path.keepOne'));
      return;
    }
    const next = chosen ? scenery.filter((b) => b !== biome) : [...scenery, biome];
    onChange({ ...value, scenery: next });
    game.refreshPage();
    if (!chosen) game.showScenery(biome);
  };

  return (
    <View>
      <Heading
        side={
          <T dim>{scenery.length ? t('unit.count', scenery.length, MAX_SCENERY) : t('path.mix')}</T>
        }
      >
        {t('path.scenery')}
      </Heading>
      <View style={styles.grid}>
        {Object.values(Biome).map((biome) => {
          const selected = scenery.includes(biome);
          return (
            <Button
              key={biome}
              size={12}
              title={t(BIOME_KEYS[biome])}
              selected={selected}
              disabled={!selected && scenery.length >= MAX_SCENERY}
              onPress={() => toggle(biome)}
              style={styles.cell}
            />
          );
        })}
      </View>
      <Heading>{t('settings.music')}</Heading>
      <ChipRow<Tune | null>
        silent
        label={t('settings.music')}
        options={[
          { value: null, title: t('path.asInSettings') },
          ...TUNE_KEYS.map((key, i) => ({ value: i as Tune, title: t(key) })),
        ]}
        value={value.tune}
        onChange={(tune) => {
          onChange({ ...value, tune });
          sound.tryTune(tune);
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: sp(5) },
  cell: { width: '23.7%', paddingHorizontal: 1 },
});
