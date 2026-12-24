import { findBestLanguageTag } from 'react-native-localize';
import type { FontFamily } from '../theme/fonts';

interface LanguageInfo {
  /** In the language itself. */
  name: string;
  /** For dates. */
  locale: string;
  rtl: boolean;
  font: FontFamily;
  comma: string;
  /** Names of the months for phones that do not know them. */
  months?: readonly string[];
}

const LTR = { rtl: false, font: 'main', comma: ', ' } as const;

/**
 * Everything the game knows about a language. A new one also needs a file in locales/,
 * a line in translate.ts and one in CFBundleLocalizations of Info.plist. Letters that
 * JetBrains Mono does not have need a font too.
 */
export const LANGUAGES = {
  en: { ...LTR, name: 'English', locale: 'en-US' },
  be: {
    ...LTR,
    name: 'Беларуская',
    locale: 'be-BY',
    months:
      'студзеня лютага сакавіка красавіка мая чэрвеня ліпеня жніўня верасня кастрычніка лістапада снежня'.split(
        ' ',
      ),
  },
  ru: { ...LTR, name: 'Русский', locale: 'ru-RU' },
  uk: { ...LTR, name: 'Українська', locale: 'uk-UA' },
  pl: { ...LTR, name: 'Polski', locale: 'pl-PL' },
  de: { ...LTR, name: 'Deutsch', locale: 'de-DE' },
  it: { ...LTR, name: 'Italiano', locale: 'it-IT' },
  ka: { ...LTR, name: 'ქართული', locale: 'ka-GE', font: 'georgian' },
  ar: { name: 'العربية', locale: 'ar-u-nu-latn', rtl: true, font: 'arabic', comma: '، ' },
} as const satisfies Record<string, LanguageInfo>;
export type Language = keyof typeof LANGUAGES;

export const languageInfo = (language: Language): LanguageInfo => LANGUAGES[language];

/** The first language of the phone's list that the game speaks. */
export const deviceLanguage = (): Language =>
  findBestLanguageTag(Object.keys(LANGUAGES) as Language[])?.languageTag ?? 'en';
