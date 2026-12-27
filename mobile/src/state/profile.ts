import { Biome, cleanScenery, LEVEL_COUNT, LEVELS_PER_WORLD } from '@void-roll/level-generator';
import type { Tune } from '@void-roll/level-generator';
import { gameDevice } from '@void-roll/game-native';
import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { deviceLanguage } from '../i18n/languages';
import type { Language } from '../i18n/languages';
import { DEFAULT_SKIN, fixSkin, FREE_PATTERNS, SHOWN_PATTERNS } from '../theme/palette';
import type { Skin } from '../theme/palette';
import { randomSeed } from '../utils/random';
import { jsonStorage } from './storage';
import type {
  AccountProvider,
  BoardKind,
  Draft,
  FreeKind,
  LastRun,
  PathSource,
  PathStyle,
  ReceivedTrack,
  Records,
  SavedPath,
} from './types';

export const MAX_PATHS = 40;
const MAX_DAILY_RECORDS = 30;
const VERSION = 2;
const DRIFT: Tune = 2;

/** What a new path can be made of. Older paths and links keep the other sceneries. */
export const PATH_SCENERY: readonly Biome[] = [
  Biome.Wasteland,
  Biome.Canyon,
  Biome.City,
  Biome.Arches,
];

export interface UnsentScore {
  distance: number;
  time: number;
}

export interface ProfileData {
  // Player
  /** Proves to the server who owns the nickname, so it is never shown to anybody. */
  playerId: string;
  /** Marks the tracks made on this phone. */
  authorId: string;
  nickname: string;
  /** The server knows that the nickname belongs to this player. */
  nicknameConfirmed: boolean;
  account: AccountProvider | null;
  tutorialDone: boolean;
  // Settings
  language: Language;
  /** The first start asks for the language once. */
  languageChosen: boolean;
  /** Tilt in degrees for a full turn of the wheel. */
  sensitivity: number;
  effects: boolean;
  music: boolean;
  tune: Tune;
  skin: Skin;
  /** The game dresses up on holidays. */
  events: boolean;
  // Last choices in the menu
  freeKind: FreeKind;
  level: number;
  pathSource: PathSource;
  pathId: string;
  receivedKey: string;
  board: BoardKind;
  /** Scenery and music for the next drawing. */
  nextStyle: PathStyle;
  // Progress
  records: Records;
  stars: Record<number, number>;
  lastRuns: Record<FreeKind, LastRun | null>;
  paths: SavedPath[];
  draft: Draft | null;
  received: ReceivedTrack[];
  /** Results that did not reach the leaderboard yet. */
  unsent: Record<string, UnsentScore>;
}

interface ProfileActions {
  update: (changes: Partial<ProfileData>) => void;
  setSkin: (changes: Partial<Skin>) => void;
}

export type Profile = ProfileData & ProfileActions;

const createDefaults = (): ProfileData => ({
  playerId: gameDevice.createUuid(),
  authorId: randomSeed(),
  nickname: '',
  nicknameConfirmed: false,
  account: null,
  tutorialDone: false,
  language: deviceLanguage(),
  languageChosen: false,
  sensitivity: 20,
  effects: true,
  music: true,
  tune: DRIFT,
  skin: DEFAULT_SKIN,
  events: true,
  freeKind: 'random',
  level: 1,
  pathSource: 'draw',
  pathId: '',
  receivedKey: '',
  board: 'free',
  nextStyle: { scenery: [Biome.Canyon], tune: null },
  records: { free: null, daily: {}, paths: {}, level: 0 },
  stars: {},
  lastRuns: { random: null, daily: null },
  paths: [],
  draft: null,
  received: [],
  unsent: {},
});

const REMOVED_SETTINGS = new Set(['tilt', 'invertThrottle', 'controls', 'firstPerson']);

/** Version 2 has fewer settings, ball patterns and sceneries to choose from. */
export function migrateProfile(saved: unknown, version: number): unknown {
  if (version >= 2 || typeof saved !== 'object' || saved === null) return saved;
  const profile = Object.fromEntries(
    Object.entries(saved).filter(([name]) => !REMOVED_SETTINGS.has(name)),
  ) as Partial<ProfileData>;
  const { skin, nextStyle, nickname } = profile;
  if (skin && !SHOWN_PATTERNS.includes(skin.pattern)) {
    profile.skin = { ...skin, pattern: DEFAULT_SKIN.pattern };
  }
  if (nextStyle) {
    const scenery = sceneryOf(nextStyle).filter((biome) => PATH_SCENERY.includes(biome));
    profile.nextStyle = { ...nextStyle, scenery: scenery.length ? scenery : [Biome.Canyon] };
  }
  // Who already plays has the language they want.
  return { ...profile, languageChosen: Boolean(nickname) };
}

/** A profile saved by an older version of the game lacks the fields added since. */
export function withDefaults<T extends ProfileData>(saved: unknown, defaults: T): T {
  if (typeof saved !== 'object' || saved === null) return defaults;
  const profile = { ...defaults, ...(saved as Partial<ProfileData>) };
  return {
    ...profile,
    skin: { ...defaults.skin, ...profile.skin },
    nextStyle: { ...defaults.nextStyle, ...profile.nextStyle },
    records: { ...defaults.records, ...profile.records },
    lastRuns: { ...defaults.lastRuns, ...profile.lastRuns },
  };
}

export const useProfile = create<Profile>()(
  persist(
    (set) => ({
      ...createDefaults(),
      update: (changes) => set(changes),
      setSkin: (changes) => set((s) => ({ skin: fixSkin({ ...s.skin, ...changes }) })),
    }),
    {
      name: 'voidroll.profile',
      version: VERSION,
      storage: jsonStorage,
      // Without this zustand throws the profile away when the version changes.
      migrate: (saved, version) => migrateProfile(saved, version) as ProfileData,
      merge: withDefaults,
      partialize: (profile): ProfileData => {
        const { update, setSkin, ...data } = profile;
        return data;
      },
    },
  ),
);

/** Resolves when the saved profile is loaded. */
export function profileReady(): Promise<void> {
  if (useProfile.persist.hasHydrated()) return Promise.resolve();
  return new Promise((resolve) => {
    useProfile.persist.onFinishHydration(() => resolve());
    // A broken document must not lock the player out.
    setTimeout(resolve, 3000);
  });
}

// Selectors and small rules

export const isSignedIn = (s: ProfileData): boolean => s.nickname !== '';
export const nextLevel = (s: ProfileData): number => Math.min(LEVEL_COUNT, s.records.level + 1);
export const totalStars = (s: ProfileData): number =>
  Object.values(s.stars).reduce((sum, n) => sum + n, 0);
export const isPatternOpen = (s: ProfileData, pattern: number): boolean =>
  pattern < FREE_PATTERNS || s.records.level >= (pattern - FREE_PATTERNS + 1) * LEVELS_PER_WORLD;
export const sceneryOf = (style: PathStyle) => cleanScenery(style.scenery);

/** Keeps only the latest days, so the document does not grow forever. */
export function withDailyRecord(
  daily: Record<string, number>,
  day: string,
  distance: number,
): Record<string, number> {
  const entries = Object.entries({ ...daily, [day]: distance });
  entries.sort(([a], [b]) => b.localeCompare(a));
  return Object.fromEntries(entries.slice(0, MAX_DAILY_RECORDS));
}
