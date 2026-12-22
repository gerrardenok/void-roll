import AsyncStorage from '@react-native-async-storage/async-storage';
import { createJSONStorage } from 'zustand/middleware';

/** The whole profile is one JSON document on the phone. */
export const jsonStorage = createJSONStorage(() => ({
  getItem: (name) => AsyncStorage.getItem(name),
  setItem: (name, value) =>
    AsyncStorage.setItem(name, value).catch((error: unknown) => {
      console.warn('Could not save the profile', error);
    }),
  removeItem: (name) => AsyncStorage.removeItem(name),
}));
