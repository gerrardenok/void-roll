import {
  Biome,
  generateLevel,
  LESSONS,
  LEVEL_COUNT,
  Pattern,
  WORLDS,
} from '@void-roll/level-generator';
import type { Level, TrackOptions, Tune } from '@void-roll/level-generator';
import type { TranslationKey, Translator } from '../i18n/translate';
import { currentPath } from '../state/paths';
import { nextLevel, sceneryOf, useProfile } from '../state/profile';
import type { FreeKind, GameMode } from '../state/types';
import { isoDay } from '../utils/format';
import { randomSeed } from '../utils/random';

/** Everything that is known about a run before it starts. */
export type RunSpec =
  | { kind: 'free'; freeKind: FreeKind; day: string; track: TrackOptions; tune: null }
  | { kind: 'level'; level: Level; track: TrackOptions; tune: null }
  | { kind: 'path'; recordId: string; name: string; track: TrackOptions; tune: Tune | null }
  | { kind: 'tutorial'; track: TrackOptions; tune: null };

export const BIOME_KEYS: Record<Biome, TranslationKey> = {
  [Biome.Wasteland]: 'biome.wasteland',
  [Biome.Canyon]: 'biome.canyon',
  [Biome.City]: 'biome.city',
  [Biome.Arches]: 'biome.arches',
  [Biome.Spikes]: 'biome.spikes',
  [Biome.Ocean]: 'biome.ocean',
  [Biome.Forest]: 'biome.forest',
  [Biome.Void]: 'biome.void',
};

export const WORLD_ABOUT: readonly TranslationKey[] = [
  'world.forest',
  'world.canyon',
  'world.city',
  'world.ocean',
  'world.void',
];

const LESSON_KEYS: Record<Pattern, TranslationKey> = {
  [Pattern.SideWall]: 'lesson.sideWall',
  [Pattern.EdgePit]: 'lesson.edgePit',
  [Pattern.CenterWall]: 'lesson.centerWall',
  [Pattern.FullWall]: 'lesson.fullWall',
  [Pattern.Chasm]: 'lesson.chasm',
  [Pattern.Gate]: 'lesson.gate',
  [Pattern.Slalom]: 'lesson.slalom',
  [Pattern.SlidingWall]: 'lesson.slidingWall',
  [Pattern.NarrowBridge]: 'lesson.narrowBridge',
  [Pattern.LowBeam]: 'lesson.lowBeam',
  [Pattern.Trapdoor]: 'lesson.trapdoor',
  [Pattern.Riser]: 'lesson.riser',
  [Pattern.Boulder]: 'lesson.boulder',
  [Pattern.MovingGate]: 'lesson.movingGate',
  [Pattern.TwinBoulders]: 'lesson.twinBoulders',
};

/** What is special about the level. */
export function levelNote(number: number, { t }: Translator): string {
  const lesson = LESSONS[number];
  if (lesson !== undefined) return t(lesson === null ? 'lesson.openEdges' : LESSON_KEYS[lesson]);
  if (number === LEVEL_COUNT) return t('level.last');
  if (number % 10 === 0) return t('level.lastHere', t(BIOME_KEYS[WORLDS[number / 10]!]));
  return t('level.harder');
}

export const levelPlace = (number: number, { t }: Translator): string =>
  t('level.about', t(BIOME_KEYS[WORLDS[Math.floor((number - 1) / 10)]!]), ((number - 1) % 10) + 1);

// A level is generated once and stays the same on its page until it is played.
const levels = new Map<number, Level>();
export function prepareLevel(number: number): Level {
  let level = levels.get(number);
  if (!level) {
    level = generateLevel(number, randomSeed);
    levels.set(number, level);
  }
  return level;
}
export const forgetLevel = (number: number): boolean => levels.delete(number);

let freeSeed = randomSeed();
export const renewFreeTrack = (): void => {
  freeSeed = randomSeed();
};

export function freeSpec(freeKind: FreeKind): RunSpec {
  const day = isoDay();
  const seed = freeKind === 'daily' ? `day:${day}` : `free:${freeSeed}`;
  return { kind: 'free', freeKind, day, track: { mode: 'free', seed }, tune: null };
}

export const levelSpec = (number: number): RunSpec => {
  const level = prepareLevel(number);
  return { kind: 'level', level, track: level.track, tune: null };
};

/** Returns null when no path is chosen yet. */
export function buildSpec(mode: GameMode): RunSpec | null {
  const profile = useProfile.getState();
  if (mode === 'free') return freeSpec(profile.freeKind);
  if (mode === 'level') return levelSpec(Math.min(profile.level, nextLevel(profile)));
  const path = currentPath();
  if (!path) return null;
  const { recordId, name, shape, tune } = path;
  const seed = `path:${recordId}`;
  return {
    kind: 'path',
    recordId,
    name,
    track: { mode: 'path', seed, shape, biomes: sceneryOf(path) },
    tune,
  };
}

export const tutorialSpec = (): RunSpec => ({
  kind: 'tutorial',
  track: { mode: 'tutorial', seed: 'tutorial', speed: 9, biome: Biome.Canyon },
  tune: null,
});
