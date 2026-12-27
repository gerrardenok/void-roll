import { WORLDS } from '@void-roll/level-generator';
import { Pressable, StyleSheet, View } from 'react-native';
import { sound } from '../audio/director';
import { Button } from '../components/Button';
import { BallPreview } from '../components/Icon';
import { Heading, WantMoreButton } from '../components/layout';
import { Segmented } from '../components/Segmented';
import { T } from '../components/T';
import { BIOME_KEYS } from '../game/spec';
import { useTranslation } from '../i18n/translate';
import type { TranslationKey } from '../i18n/translate';
import { isPatternOpen, useProfile } from '../state/profile';
import {
  areColorsClose,
  BALL_COLORS,
  DANGER_COLORS,
  DEFAULT_SKIN,
  FREE_PATTERNS,
  PATTERNS,
  SHOWN_PATTERNS,
  THEMES,
  WORLD_COLORS,
  worldColorOf,
} from '../theme/palette';
import type { BallColor, DangerColor, WorldColor } from '../theme/palette';
import { HAIRLINE, sp, TOUCH } from '../theme/metrics';
import { UI } from '../theme/palette';
import { useColors } from '../theme/useColors';
import { useFestive } from '../theme/useFestive';
import { pickOne } from '../utils/random';

const keysOf = <K extends string>(palette: Record<K, string>): K[] => Object.keys(palette) as K[];

export function CustomizeScreen() {
  const { t } = useTranslation();
  const { skin, events, setSkin, update } = useProfile();
  const festive = useFestive();
  const world = worldColorOf(skin);
  return (
    <View>
      {festive && (
        <T size={13} dim>
          {t('custom.lookNow')}
        </T>
      )}
      <Heading side={<WantMoreButton what="patterns" />}>{t('custom.pattern')}</Heading>
      <View style={styles.patterns}>
        {SHOWN_PATTERNS.map((pattern) => (
          <PatternButton key={pattern} pattern={pattern} />
        ))}
      </View>
      <Swatches<BallColor>
        title={t('custom.ball')}
        palette={BALL_COLORS}
        value={skin.ball}
        onChange={(ball) => setSkin({ ball })}
      />
      <Swatches<DangerColor>
        title={t('custom.danger')}
        palette={DANGER_COLORS}
        value={skin.danger}
        isDisabled={(color) => areColorsClose(color, world)}
        onChange={(danger) => setSkin({ danger })}
      />
      <Heading>{t('custom.theme')}</Heading>
      <Segmented
        label={t('custom.theme')}
        options={THEMES.map((theme) => ({
          value: theme,
          title: t(`theme.${theme}`),
          testID: `theme-${theme}`,
        }))}
        value={skin.theme}
        onChange={(theme) => setSkin({ theme })}
      />
      {skin.theme === 'classic' && (
        <Swatches<WorldColor>
          title={t('custom.world')}
          palette={WORLD_COLORS}
          value={skin.world}
          onChange={(value) => setSkin({ world: value })}
        />
      )}
      <Heading>{t('custom.look')}</Heading>
      <Segmented
        label={t('custom.look')}
        options={[
          { value: true, title: t('custom.lookEvents'), testID: 'look-events' },
          { value: false, title: t('custom.lookUsual'), testID: 'look-usual' },
        ]}
        value={events}
        onChange={(value) => update({ events: value })}
      />
      <T size={13} dim>
        {t('custom.lookAbout')}
      </T>
    </View>
  );
}

/** Stays under the scrolling part, so it is in sight on short phones too. */
export function CustomizeFooter() {
  const { t } = useTranslation();
  const setSkin = useProfile((s) => s.setSkin);
  const surprise = (): void => {
    const profile = useProfile.getState();
    setSkin({
      pattern: pickOne(SHOWN_PATTERNS.filter((i) => isPatternOpen(profile, i))),
      ball: pickOne(keysOf(BALL_COLORS)),
      danger: pickOne(keysOf(DANGER_COLORS)),
      world: pickOne(keysOf(WORLD_COLORS)),
    });
  };
  return (
    <View style={styles.row}>
      <Button
        title={t('custom.surprise')}
        testID="surprise"
        onPress={surprise}
        style={styles.grow}
      />
      <Button
        title={t('common.reset')}
        testID="reset-skin"
        onPress={() => setSkin(DEFAULT_SKIN)}
        style={styles.grow}
      />
    </View>
  );
}

function PatternButton({ pattern }: { pattern: number }) {
  const { t } = useTranslation();
  const { ink } = useColors();
  const open = useProfile((s) => isPatternOpen(s, pattern));
  const selected = useProfile((s) => s.skin.pattern === pattern);
  const setSkin = useProfile((s) => s.setSkin);
  const name = t(PATTERNS[pattern]!);
  // A locked pattern shows the location that opens it.
  const place = open ? '' : t(BIOME_KEYS[WORLDS[pattern - FREE_PATTERNS]!]);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={open ? name : `${name}: ${t('custom.clear', place)}`}
      accessibilityState={{ selected, disabled: !open }}
      disabled={!open}
      onPress={() => {
        sound.play('tap');
        setSkin({ pattern });
      }}
      style={[
        styles.pattern,
        selected && { borderColor: ink, borderWidth: 2 },
        !open && styles.locked,
      ]}
    >
      <BallPreview pattern={pattern} size={46} />
      <T size={11.5} center numberOfLines={1} adjustsFontSizeToFit maxFontSizeMultiplier={1}>
        {open ? name : place}
      </T>
    </Pressable>
  );
}

interface SwatchesProps<K extends string> {
  title: string;
  palette: Record<K, string>;
  value: K;
  onChange: (name: K) => void;
  isDisabled?: (color: string) => boolean;
}

function Swatches<K extends BallColor | DangerColor | WorldColor>({
  title,
  palette,
  value,
  onChange,
  isDisabled,
}: SwatchesProps<K>) {
  const { t } = useTranslation();
  return (
    <>
      <Heading>{title}</Heading>
      <View style={styles.swatches}>
        {keysOf(palette).map((name) => {
          const color = palette[name];
          const disabled = isDisabled?.(color) ?? false;
          const selected = name === value;
          return (
            <Pressable
              key={name}
              accessibilityRole="button"
              accessibilityLabel={t(`color.${name}` satisfies TranslationKey)}
              accessibilityState={{ selected, disabled }}
              disabled={disabled}
              onPress={() => {
                sound.play('tap');
                onChange(name);
              }}
              style={[styles.swatch, disabled && styles.faint]}
            >
              <View style={[styles.ring, selected && { borderColor: color }]}>
                <View style={[styles.color, { backgroundColor: color }]} />
              </View>
            </Pressable>
          );
        })}
      </View>
    </>
  );
}

const styles = StyleSheet.create({
  grow: { flex: 1 },
  row: { flexDirection: 'row', gap: sp(8), paddingTop: sp(8) },
  patterns: { flexDirection: 'row', flexWrap: 'wrap', gap: sp(6) },
  pattern: {
    width: '18.5%',
    alignItems: 'center',
    paddingVertical: sp(4),
    gap: sp(2),
    borderWidth: HAIRLINE,
    borderColor: UI.line,
    borderRadius: 3,
    backgroundColor: UI.black,
  },
  locked: { opacity: 0.38 },
  faint: { opacity: 0.2 },
  swatches: { flexDirection: 'row' },
  swatch: { flex: 1, height: TOUCH, alignItems: 'center', justifyContent: 'center' },
  ring: { borderWidth: 2, borderColor: 'transparent', borderRadius: 30, padding: 2 },
  color: { width: sp(28), height: sp(28), borderRadius: 30 },
});
