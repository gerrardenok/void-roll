import type { Biome, PathShape, SharedTrack, Tune } from '@void-roll/level-generator';
import type { CrashReason } from '@void-roll/level-generator';

export type GameMode = 'free' | 'level' | 'path';
export type FreeKind = 'random' | 'daily';
export type PathSource = 'saved' | 'shared' | 'draw';
export type AccountProvider = 'gameCenter' | 'playGames';
export type BoardKind = 'free' | 'daily';

export interface PathStyle {
  scenery: Biome[];
  /** null follows the settings. */
  tune: Tune | null;
}

export interface Draft extends PathStyle {
  id: string;
  name: string;
  shape: PathShape;
}

/** What was said in the last link, to give the next one a new version when it changes. */
export interface ShareRecord {
  version: number;
  day: string;
  signature: string;
}

export interface SavedPath extends Draft {
  by: string;
  createdAt: number;
  shared: ShareRecord | null;
  /** The received track this path was copied from, and its version. */
  source: { key: string; version: number } | null;
}

export interface ReceivedTrack extends SharedTrack {
  key: string;
  shapeId: string;
}

export interface LastRun {
  day: string;
  distance: number;
  time: number;
  locations: number;
  /** left: the player ended the run from the pause. */
  crash: CrashReason | 'left';
  at: number;
  /** The road from above. */
  trail: [number, number][];
}

export interface Records {
  free: number | null;
  daily: Record<string, number>;
  /** Best times by the id of the path, seconds. */
  paths: Record<string, number>;
  /** The highest finished level. */
  level: number;
}
