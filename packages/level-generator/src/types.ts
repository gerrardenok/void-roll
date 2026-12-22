/** The numbers are shared with the native renderer, do not reorder them. */
export const Biome = {
  Wasteland: 0,
  Canyon: 1,
  City: 2,
  Arches: 3,
  Spikes: 4,
  Ocean: 5,
  Forest: 6,
  Void: 7,
} as const;
export type Biome = (typeof Biome)[keyof typeof Biome];

export const BIOME_NAMES = [
  'Wasteland',
  'Canyon',
  'City',
  'Arches',
  'Spikes',
  'Ocean',
  'Forest',
  'Void',
] as const;
export type BiomeName = (typeof BIOME_NAMES)[number];
export const BIOME_COUNT = BIOME_NAMES.length;

/** Shapes the simulation knows. The numbers are shared with the native renderer. */
export const ObstacleType = {
  Pit: 0,
  Wall: 1,
  SlidingWall: 2,
  Trapdoor: 3,
  Beam: 4,
  Riser: 5,
  Boulder: 6,
} as const;
export type ObstacleType = (typeof ObstacleType)[keyof typeof ObstacleType];

/** Arrangements the generator places on the road. */
export const Pattern = {
  SideWall: 0,
  EdgePit: 1,
  CenterWall: 2,
  FullWall: 3,
  Chasm: 4,
  Gate: 5,
  Slalom: 6,
  SlidingWall: 7,
  NarrowBridge: 8,
  LowBeam: 9,
  Trapdoor: 10,
  Riser: 11,
  Boulder: 12,
  MovingGate: 13,
  TwinBoulders: 14,
} as const;
export type Pattern = (typeof Pattern)[keyof typeof Pattern];
export const PATTERN_COUNT = 15;

export interface Obstacle {
  type: ObstacleType;
  /** Left and right edges across the road, in metres from its center. */
  left: number;
  right: number;
  /** Start along the road and length, in metres. */
  z: number;
  length: number;
  /** Covers the whole width, so it has to be jumped. */
  full: boolean;
  phase: number;
  period: number;
  amplitude: number;
  /** How far ahead of its place a boulder starts. */
  room: number;
  /** Shape at this moment, filled by updateObstacle. */
  liveLeft: number;
  liveRight: number;
  liveZ: number;
  liveHeight: number;
}

export interface Spark {
  z: number;
  x: number;
  taken: boolean;
}

export type GateKind = 'quarter' | 'half' | 'lastQuarter' | 'finish' | 'rival' | 'personalBest';

export interface Gate {
  z: number;
  kind: GateKind;
  /** Name of the rival whose record stands here. */
  name?: string;
}

export interface BiomeSpan {
  biome: Biome;
  from: number;
  to: number;
}

/** A point of a drawn line: sideways, forward, height. */
export type Point = readonly [x: number, y: number, z: number];

export interface PathShape {
  points: readonly Point[];
  length: number;
}

interface CommonOptions {
  seed: string;
}

/** An endless road that gets faster and harder. */
export interface FreeTrackOptions extends CommonOptions {
  mode: 'free';
}

/** A downhill stage with a fixed number of obstacles. */
export interface LevelTrackOptions extends CommonOptions {
  mode: 'level';
  speed: number;
  fall: number;
  difficulty: number;
  obstacleCount: number;
  sparkCount: number;
  /** How often each pattern comes up. */
  weights: readonly number[];
  biome: Biome;
  railsEverywhere: boolean;
  /** Share of the road that has rails. Default depends on the difficulty. */
  railShare?: number;
}

/** A road that follows a drawn line. */
export interface PathTrackOptions extends CommonOptions {
  mode: 'path';
  shape: PathShape;
  biomes: readonly Biome[];
}

/** A calm road without obstacles; the tutorial puts them on the way. */
export interface TutorialTrackOptions extends CommonOptions {
  mode: 'tutorial';
  speed: number;
  biome: Biome;
}

export type TrackOptions =
  FreeTrackOptions | LevelTrackOptions | PathTrackOptions | TutorialTrackOptions;

/** Another stretch of the road seen from here: its span across and its height. */
export interface Deck {
  left: number;
  right: number;
  height: number;
}

/** A place where the road goes over itself. */
export interface Crossing {
  index: number;
  level: number;
}
