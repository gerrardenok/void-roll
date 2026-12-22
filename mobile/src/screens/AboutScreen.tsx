import { Linking, Pressable, StyleSheet, View } from 'react-native';
import { sound } from '../audio/director';
import { BrandIcon } from '../components/Icon';
import { T } from '../components/T';
import { APP_VERSION, AUTHOR, REPOSITORY_URL, SUPPORT_URL } from '../config/app';
import { useTranslation } from '../i18n/translate';
import type { BrandName } from '../render/iconShapes';
import { useSession } from '../state/session';
import { HAIRLINE, sp } from '../theme/metrics';
import { UI } from '../theme/palette';

export function AboutScreen() {
  // After "Want more?" the answer to it goes first.
  const asked = useSession((s) => s.wantMore !== 'something');
  return (
    <View style={asked ? styles.askedFirst : styles.sections}>
      <GameFacts />
      <Ways />
    </View>
  );
}

function Ways() {
  const { t } = useTranslation();
  const wantMore = useSession((s) => s.wantMore);
  return (
    <View style={styles.section}>
      <T bold size={17}>
        {t(`want.${wantMore}`)}
      </T>
      <T>{t('want.ways')}</T>
      <Way
        brand="github"
        name="GitHub"
        title={t('want.contribute')}
        text={t('want.contributeText')}
        url={REPOSITORY_URL}
      />
      <Way
        brand="boosty"
        name="Boosty"
        title={t('want.donate')}
        text={t('want.donateText')}
        url={SUPPORT_URL}
      />
      <T>{t('want.thanks')}</T>
    </View>
  );
}

interface WayProps {
  brand: BrandName;
  name: string;
  title: string;
  text: string;
  /** Empty while there is no page. */
  url: string;
}

function Way({ brand, name, title, text, url }: WayProps) {
  const { t } = useTranslation();
  const ready = url !== '';
  return (
    <Pressable
      accessibilityRole="link"
      accessibilityLabel={`${title}. ${name}`}
      disabled={!ready}
      onPress={() => {
        sound.play('tap');
        Linking.openURL(url).catch(() => undefined);
      }}
      style={[styles.way, !ready && styles.soon]}
    >
      <BrandIcon name={brand} size={28} />
      <View style={styles.grow}>
        <T bold size={15}>
          {title}
        </T>
        <T size={13}>{text}</T>
        <T size={13} dim ltr={ready}>
          {ready ? url.replace(/^https?:\/\//, '') : t('want.soon', name)}
        </T>
      </View>
    </Pressable>
  );
}

function GameFacts() {
  const { t } = useTranslation();
  const facts = [
    [t('about.version'), APP_VERSION],
    [t('about.createdBy'), AUTHOR],
    [t('about.license'), t('about.licenseText')],
    [t('about.fonts'), 'JetBrains Mono, IBM Plex Sans Arabic (OFL)'],
    [t('about.brandIcons'), 'Font Awesome (CC BY 4.0), Simple Icons'],
  ] as const;
  return (
    <View style={styles.section}>
      <T size={15}>{t('about.lead')}</T>
      <View>
        {facts.map(([name, value]) => (
          <View key={name} style={styles.fact}>
            <T dim style={styles.factName}>
              {name}
            </T>
            <T style={styles.grow}>{value}</T>
          </View>
        ))}
      </View>
      <T>{t('about.rights')}</T>
      <T>{t('about.privacy')}</T>
    </View>
  );
}

const styles = StyleSheet.create({
  grow: { flex: 1 },
  sections: { gap: sp(14) },
  askedFirst: { flexDirection: 'column-reverse', gap: sp(14) },
  section: { gap: sp(10) },
  way: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: sp(14),
    paddingHorizontal: sp(14),
    paddingVertical: sp(12),
    borderWidth: HAIRLINE,
    borderColor: UI.line,
    borderRadius: 3,
  },
  soon: { borderStyle: 'dashed' },
  fact: { flexDirection: 'row', gap: sp(12), marginBottom: sp(4) },
  factName: { width: '32%' },
});
