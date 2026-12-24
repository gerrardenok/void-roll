import type { Tune } from '@void-roll/level-generator';
import { StyleSheet, View } from 'react-native';
import { sound } from '../audio/director';
import { TUNE_KEYS } from '../audio/music';
import { Button } from '../components/Button';
import { LanguageSelect } from '../components/LanguageSelect';
import { Heading, WantMoreButton } from '../components/layout';
import { ChipRow, Segmented } from '../components/Segmented';
import { T } from '../components/T';
import { applyTiltSettings } from '../game/device';
import { useTranslation } from '../i18n/translate';
import { useProfile } from '../state/profile';
import { useSession } from '../state/session';
import { sp } from '../theme/metrics';

/** `paused` leaves only what matters in the middle of a run. */
export function SettingsScreen({ paused = false }: { paused?: boolean }) {
  const { t } = useTranslation();
  return (
    <View>
      <TiltSettings />
      {!paused && (
        <>
          <Heading>{t('settings.language')}</Heading>
          <LanguageSelect />
        </>
      )}
      <SoundSettings full={!paused} />
    </View>
  );
}

function TiltSettings() {
  const { t } = useTranslation();
  const { sensitivity, update } = useProfile();
  const works = useSession((s) => s.tiltWorks);
  return (
    <View>
      <Heading>{t('settings.tilt')}</Heading>
      {works ? (
        <Segmented
          options={[
            { value: 28, title: t('settings.smooth') },
            { value: 20, title: t('settings.normal') },
            { value: 13, title: t('settings.sharp') },
          ]}
          value={sensitivity}
          onChange={(value) => {
            update({ sensitivity: value });
            applyTiltSettings();
          }}
        />
      ) : (
        <T size={13} dim>
          {t('settings.noMotion')}
        </T>
      )}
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
          <Heading side={<WantMoreButton what="sounds" />}>{t('settings.music')}</Heading>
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
});
