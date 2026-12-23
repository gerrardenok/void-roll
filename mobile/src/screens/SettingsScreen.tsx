import type { Tune } from '@void-roll/level-generator';
import { StyleSheet, View } from 'react-native';
import { sound } from '../audio/director';
import { SAMPLES } from '../audio/effects';
import { TUNE_KEYS } from '../audio/music';
import { Button } from '../components/Button';
import { LanguagePicker } from '../components/LanguagePicker';
import { Heading, Tips, WantMoreButton } from '../components/layout';
import { ChipRow, Segmented } from '../components/Segmented';
import { T } from '../components/T';
import { CONTROLS_ABOUT, tiltHint, visibleControls } from '../game/controls';
import { applyTiltSettings } from '../game/device';
import { useTranslation } from '../i18n/translate';
import { useProfile } from '../state/profile';
import { useSession } from '../state/session';
import type { ScreenControls } from '../state/types';
import { sp } from '../theme/metrics';

/** `paused` leaves only what matters in the middle of a run. */
export function SettingsScreen({ paused = false }: { paused?: boolean }) {
  return (
    <View>
      <TiltSettings />
      <ScreenSettings />
      <ViewSettings />
      {!paused && <LanguagePicker />}
      <SoundSettings full={!paused} />
    </View>
  );
}

function TiltSettings() {
  const { t } = useTranslation();
  const { tilt, sensitivity, invertThrottle, update } = useProfile();
  const works = useSession((s) => s.tiltWorks);
  const change = (changes: Parameters<typeof update>[0]): void => {
    update(changes);
    applyTiltSettings();
  };
  return (
    <View>
      <Heading>{t('settings.tilt')}</Heading>
      <Segmented
        options={[
          { value: true, title: t('common.on') },
          { value: false, title: t('common.off') },
        ]}
        value={tilt}
        onChange={(value) => change({ tilt: value })}
      />
      {tilt && !works && (
        <T size={13} dim>
          {t('settings.noMotion')}
        </T>
      )}
      {tilt && works && (
        <>
          <Segmented
            options={[
              { value: 28, title: t('settings.smooth') },
              { value: 20, title: t('settings.normal') },
              { value: 13, title: t('settings.sharp') },
            ]}
            value={sensitivity}
            onChange={(value) => change({ sensitivity: value })}
          />
          <Segmented
            options={[
              { value: false, title: t('settings.awayFaster') },
              { value: true, title: t('settings.awaySlower') },
            ]}
            value={invertThrottle}
            onChange={(value) => change({ invertThrottle: value })}
          />
          <Tips
            lines={[
              t(tiltHint('steer', invertThrottle)),
              t(tiltHint('speed', invertThrottle)),
              t('tilt.jump'),
            ]}
          />
        </>
      )}
    </View>
  );
}

function ScreenSettings() {
  const { t } = useTranslation();
  const { controls, tilt, update } = useProfile();
  const works = useSession((s) => s.tiltWorks);
  const shown = visibleControls(controls, tilt && works);
  return (
    <View>
      <Heading>{t('settings.screen')}</Heading>
      <Segmented<ScreenControls>
        options={[
          { value: 'zones', title: t('settings.areas') },
          { value: 'buttons', title: t('settings.buttons'), testID: 'controls-buttons' },
          // Something has to steer the ball.
          { value: 'none', title: t('settings.nothing'), disabled: !(tilt && works) },
        ]}
        value={shown}
        onChange={(value) => update({ controls: value })}
      />
      <T style={styles.about}>{t(CONTROLS_ABOUT[shown])}</T>
    </View>
  );
}

function ViewSettings() {
  const { t } = useTranslation();
  const firstPerson = useProfile((s) => s.firstPerson);
  const update = useProfile((s) => s.update);
  return (
    <View>
      <Heading>{t('settings.view')}</Heading>
      <Segmented
        options={[
          { value: false, title: t('settings.chase') },
          { value: true, title: t('settings.firstPerson') },
        ]}
        value={firstPerson}
        onChange={(value) => update({ firstPerson: value })}
      />
    </View>
  );
}

function SoundSettings({ full }: { full: boolean }) {
  const { t } = useTranslation();
  const { effects, music, tune, update } = useProfile();
  return (
    <View>
      <Heading>{t('settings.sound')}</Heading>
      <View style={styles.row}>
        <Button
          title={t(effects ? 'settings.effectsOn' : 'settings.effectsOff')}
          selected={effects}
          onPress={() => update({ effects: !effects })}
          style={styles.grow}
        />
        <Button
          title={t(music ? 'settings.musicOn' : 'settings.musicOff')}
          selected={music}
          onPress={() => {
            sound.stopTrial();
            update({ music: !music });
          }}
          style={styles.grow}
        />
      </View>
      {full && (
        <>
          <Heading side={<WantMoreButton what="sounds" />}>{t('settings.listen')}</Heading>
          <ChipRow
            silent
            label={t('settings.listen')}
            options={SAMPLES.map(([value, key]) => ({ value, title: t(key), disabled: !effects }))}
            value={null}
            onChange={(name) => {
              if (name) sound.play(name);
            }}
          />
          <Heading>{t('settings.music')}</Heading>
          <ChipRow
            silent
            label={t('settings.music')}
            options={TUNE_KEYS.map((key, i) => ({
              value: i as Tune,
              title: t(key),
              disabled: !music,
            }))}
            value={music ? tune : null}
            onChange={(value) => {
              if (value === null) return;
              update({ tune: value });
              sound.tryTune(value);
            }}
          />
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  grow: { flex: 1 },
  row: { flexDirection: 'row', gap: sp(8) },
  about: { marginBottom: sp(6) },
});
