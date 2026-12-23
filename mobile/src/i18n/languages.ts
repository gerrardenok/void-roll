import { findBestLanguageTag } from 'react-native-localize';

export const LANGUAGES = { en: 'English', be: 'Беларуская', ru: 'Русский', ar: 'العربية' } as const;
export type Language = keyof typeof LANGUAGES;

/** The first language of the phone's list that the game speaks. */
export const deviceLanguage = (): Language =>
  findBestLanguageTag(Object.keys(LANGUAGES) as Language[])?.languageTag ?? 'en';
