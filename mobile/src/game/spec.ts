import {
  Biome,
  generateLevel,
  LESSONS,
  LEVEL_COUNT,
  LEVELS_PER_WORLD,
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
  if (number % LEVELS_PER_WORLD === 0)
    return t('level.lastHere', t(BIOME_KEYS[WORLDS[number / LEVELS_PER_WORLD]!]));
  return t('level.harder');
}

export function levelPlace(number: number, { t }: Translator): string {
  const world = WORLDS[Math.floor((number - 1) / LEVELS_PER_WORLD)]!;
  return t('level.about', t(BIOME_KEYS[world]), ((number - 1) % LEVELS_PER_WORLD) + 1);
}

/** What each of the three stars is given for. */
export function taskTexts({ track, task, speedGoal }: Level, { t }: Translator): string[] {
  const goal = t('unit.speed', speedGoal);
  let third = t('task.both', goal);
  if (task === 'rail') third = t('task.rail');
  if (task === 'speed') third = t('task.speed', goal);
  return [t('task.finish'), t('task.sparks', track.sparkCount), third];
}

const CRASH_KEYS = {
  wall: 'crash.wall',
  beam: 'crash.beam',
  boulder: 'crash.boulder',
  pit: 'crash.pit',
  edge: 'crash.edge',
  left: 'crash.left',
} as const satisfies Record<string, TranslationKey>;
export const crashKey = (reason: keyof typeof CRASH_KEYS): TranslationKey => CRASH_KEYS[reason];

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

/** The track of the day changes at midnight. */
export const isOutdated = (spec: RunSpec | null): boolean =>
  spec?.kind === 'free' && spec.day !== isoDay();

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
