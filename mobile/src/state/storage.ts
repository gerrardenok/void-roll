import AsyncStorage from '@react-native-async-storage/async-storage';
import { createJSONStorage } from 'zustand/middleware';
import type { StateStorage } from 'zustand/middleware';

const isJson = (text: string): boolean => {
  try {
    JSON.parse(text);
    return true;
  } catch {
    return false;
  }
};

let lastSave: Promise<void> = Promise.resolve();

/** Resolves when everything that was changed until now is on the disk. */
export const savesFinished = (): Promise<void> => lastSave;

/**
 * Every save replaces the whole document. So nothing is saved until the old one was read,
 * and an unreadable one is put aside.
 */
export function createSafeStorage(): StateStorage<Promise<void>> {
  let loaded = false;
  return {
    async getItem(name) {
      let text: string | null;
      try {
        text = await AsyncStorage.getItem(name);
      } catch (error) {
        console.warn('Could not read the profile, this session is not saved', error);
        return null;
      }
      if (text !== null && !isJson(text)) {
        console.warn('The profile is damaged, a copy is kept');
        await AsyncStorage.setItem(`${name}.damaged`, text).catch(() => undefined);
        text = null;
      }
      loaded = true;
      return text;
    },
    setItem(name, value) {
      if (!loaded) return Promise.resolve();
      const save = AsyncStorage.setItem(name, value).catch((error: unknown) => {
        console.warn('Could not save the profile', error);
      });
      lastSave = Promise.all([lastSave, save]).then(() => undefined);
      return save;
    },
    removeItem: (name) => AsyncStorage.removeItem(name),
  };
}

/** The whole profile is one JSON document on the phone. */
export const jsonStorage = createJSONStorage(createSafeStorage);
