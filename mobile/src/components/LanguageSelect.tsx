import { LANGUAGES } from '../i18n/languages';
import type { Language } from '../i18n/languages';
import { useTranslation } from '../i18n/translate';
import { useProfile } from '../state/profile';
import { Select } from './Select';
import { T } from './T';

const OPTIONS = Object.keys(LANGUAGES) as Language[];

export function LanguageSelect() {
  const { t, language } = useTranslation();
  const update = useProfile((s) => s.update);
  return (
    <Select<Language>
      options={OPTIONS}
      value={language}
      onChange={(value) => update({ language: value })}
      label={t('settings.language')}
      titleOf={(value) => LANGUAGES[value].name}
      renderTitle={(value, color) => (
        <T size={16} language={value} color={color}>
          {LANGUAGES[value].name}
        </T>
      )}
      testID="language"
    />
  );
}
