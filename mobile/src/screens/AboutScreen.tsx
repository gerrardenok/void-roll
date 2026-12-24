import { Linking, Pressable, StyleSheet, View } from 'react-native';
import { sound } from '../audio/director';
import { BrandIcon } from '../components/Icon';
import { T } from '../components/T';
import { APP_VERSION, AUTHOR, REPOSITORY_URL } from '../config/app';
import { useTranslation } from '../i18n/translate';
import { useSession } from '../state/session';
import { HAIRLINE, sp } from '../theme/metrics';
import { UI } from '../theme/palette';

export function AboutScreen() {
  // After "Want more?" the answer to it goes first.
  const asked = useSession((s) => s.wantMore !== 'something');
  return (
    <View style={asked ? styles.askedFirst : styles.sections}>
      <GameFacts />
      <Contribute />
    </View>
  );
}

/** No donation links here: the stores allow only their own payments in the app. */
function Contribute() {
  const { t } = useTranslation();
  const wantMore = useSession((s) => s.wantMore);
  const title = t('want.contribute');
  return (
    <View style={styles.section}>
      <T bold size={17}>
        {t(`want.${wantMore}`)}
      </T>
      <Pressable
        accessibilityRole="link"
        accessibilityLabel={`${title}. GitHub`}
        onPress={() => {
          sound.play('tap');
          Linking.openURL(REPOSITORY_URL).catch(() => undefined);
        }}
        style={styles.card}
      >
        <BrandIcon name="github" size={28} />
        <View style={styles.grow}>
          <T bold size={15}>
            {title}
          </T>
          <T size={13}>{t('want.contributeText')}</T>
          <T size={13} dim ltr>
            {REPOSITORY_URL.replace(/^https?:\/\//, '')}
          </T>
        </View>
      </Pressable>
    </View>
  );
}

function GameFacts() {
  const { t } = useTranslation();
  const facts = [
    [t('about.version'), APP_VERSION],
    [t('about.createdBy'), AUTHOR],
    [t('about.license'), t('about.licenseText')],
    [t('about.fonts'), 'JetBrains Mono, IBM Plex Sans Arabic, Noto Sans Georgian (OFL)'],
    [t('about.brandIcons'), 'Font Awesome (CC BY 4.0)'],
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
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: sp(14),
    paddingHorizontal: sp(14),
    paddingVertical: sp(12),
    borderWidth: HAIRLINE,
    borderColor: UI.line,
    borderRadius: 3,
  },
  fact: { flexDirection: 'row', gap: sp(12), marginBottom: sp(4) },
  factName: { width: '32%' },
});
