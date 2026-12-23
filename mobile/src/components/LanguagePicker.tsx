import { LANGUAGES } from '../i18n/languages';
import type { Language } from '../i18n/languages';
import { useTranslation } from '../i18n/translate';
import { useProfile } from '../state/profile';
import { Heading } from './layout';
import { ChipRow } from './Segmented';

const OPTIONS = Object.entries(LANGUAGES).map(([value, title]) => ({
  value: value as Language,
  title,
}));

export function LanguagePicker() {
  const { t, language } = useTranslation();
  const update = useProfile((s) => s.update);
  return (
    <>
      <Heading>{t('settings.language')}</Heading>
      <ChipRow
        label={t('settings.language')}
        options={OPTIONS}
        value={language}
        onChange={(value) => update({ language: value })}
      />
    </>
  );
}
