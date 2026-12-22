import { useMemo } from 'react';
import { useProfile } from '../state/profile';
import ar from './locales/ar.json';
import be from './locales/be.json';
import en from './locales/en.json';
import ru from './locales/ru.json';

export type TranslationKey = keyof typeof en;
export const LANGUAGES = { en: 'English', be: 'Беларуская', ru: 'Русский', ar: 'العربية' } as const;
export type Language = keyof typeof LANGUAGES;

const DICTIONARIES: Record<Language, Record<TranslationKey, string>> = { en, be, ru, ar };
const LOCALES: Record<Language, string> = {
  en: 'en-US',
  be: 'be-BY',
  ru: 'ru-RU',
  ar: 'ar-u-nu-latn',
};
// Not every phone knows Belarusian month names.
const BELARUSIAN_MONTHS =
  'студзеня лютага сакавіка красавіка мая чэрвеня ліпеня жніўня верасня кастрычніка лістапада снежня'.split(
    ' ',
  );

export type Translate = (key: TranslationKey, ...values: (string | number)[]) => string;

function formatDate(date: Date, language: Language): string {
  const year = date.getFullYear();
  const showYear = year !== new Date().getFullYear();
  if (language === 'be') {
    const day = `${date.getDate()} ${BELARUSIAN_MONTHS[date.getMonth()]}`;
    return showYear ? `${day} ${year}` : day;
  }
  return date.toLocaleDateString(LOCALES[language], {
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
  const rtl = language === 'ar';
  // Isolation keeps Latin names in their place inside an Arabic sentence.
  const wrap = (value: string | number): string =>
    rtl && typeof value === 'string' ? `\u2068${value}\u2069` : String(value);
  return {
    language,
    rtl,
    comma: rtl ? '، ' : ', ',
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

export function deviceLanguage(): Language {
  const code = Intl.DateTimeFormat().resolvedOptions().locale.slice(0, 2);
  return code in LANGUAGES ? (code as Language) : 'en';
}
