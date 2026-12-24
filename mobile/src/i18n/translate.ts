import { useMemo } from 'react';
import { useProfile } from '../state/profile';
import { languageInfo } from './languages';
import type { Language } from './languages';
import ar from './locales/ar.json';
import be from './locales/be.json';
import de from './locales/de.json';
import en from './locales/en.json';
import it from './locales/it.json';
import ka from './locales/ka.json';
import pl from './locales/pl.json';
import ru from './locales/ru.json';
import uk from './locales/uk.json';

export type TranslationKey = keyof typeof en;

const DICTIONARIES: Record<Language, Record<TranslationKey, string>> = {
  en,
  be,
  ru,
  uk,
  pl,
  de,
  it,
  ka,
  ar,
};
export type Translate = (key: TranslationKey, ...values: (string | number)[]) => string;

function formatDate(date: Date, language: Language): string {
  const { locale, months } = languageInfo(language);
  const year = date.getFullYear();
  const showYear = year !== new Date().getFullYear();
  if (months) {
    const day = `${date.getDate()} ${months[date.getMonth()]}`;
    return showYear ? `${day} ${year}` : day;
  }
  return date.toLocaleDateString(locale, {
    day: 'numeric',
    month: 'long',
    ...(showYear && { year: 'numeric' }),
  });
}

export interface Translator {
  language: Language;
  rtl: boolean;
  t: Translate;
  comma: string;
  date: (date: Date) => string;
}

function createTranslator(language: Language): Translator {
  const dictionary = DICTIONARIES[language];
  const { rtl, comma } = languageInfo(language);
  // Isolation keeps Latin names in their place inside an Arabic sentence.
  const wrap = (value: string | number): string =>
    rtl && typeof value === 'string' ? `\u2068${value}\u2069` : String(value);
  return {
    language,
    rtl,
    comma,
    t: (key, ...values) =>
      dictionary[key].replace(/\{(\d)\}/g, (_, i: string) => wrap(values[Number(i)] ?? '')),
    date: (date) => formatDate(date, language),
  };
}

const cache = new Map<Language, Translator>();
/** For code outside of components. */
export function getTranslator(language: Language = useProfile.getState().language): Translator {
  let translator = cache.get(language);
  if (!translator) {
    translator = createTranslator(language);
    cache.set(language, translator);
  }
  return translator;
}

export function useTranslation(): Translator {
  const language = useProfile((s) => s.language);
  return useMemo(() => getTranslator(language), [language]);
}
