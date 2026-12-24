import { StyleSheet, View } from 'react-native';
import { Button } from '../components/Button';
import { LanguageSelect } from '../components/LanguageSelect';
import { T } from '../components/T';
import { confirmLanguage } from '../game/flow';
import { useTranslation } from '../i18n/translate';
import { sp } from '../theme/metrics';

/** The very first screen after the start, seen once. */
export function LanguageScreen() {
  const { t } = useTranslation();
  return (
    <View>
      <LanguageSelect />
      <T size={13} dim>
        {t('language.about')}
      </T>
      <Button
        kind="primary"
        size={17}
        title={t('common.continue')}
        testID="language-continue"
        onPress={confirmLanguage}
        style={styles.submit}
      />
    </View>
  );
}

const styles = StyleSheet.create({ submit: { marginTop: sp(12), minHeight: sp(54) } });
