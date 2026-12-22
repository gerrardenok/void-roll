import { BridgeBuilder } from './bridges';
import type { RoadArrays } from './bridges';
import { clamp, smoothstep } from './math';
import { placePattern } from './obstacles';
import { createRandom, hashString } from './random';
import type { Random } from './random';
import { buildElevation, buildRoadLine } from './roadLine';
import { Biome, BIOME_COUNT, PATTERN_COUNT } from './types';
import type {
  BiomeSpan,
  Crossing,
  Deck,
  Gate,
  Obstacle,
  Pattern,
  Spark,
  TrackOptions,
} from './types';

/** How far down an endless road each pattern first shows up, and how often it comes after that. */
const FREE_FROM = [
  0, 70, 150, 240, 380, 560, 800, 1900, 1350, 1050, 1650, 2200, 3000, 2600, 3600,
] as const;
const FREE_OFTEN = [3, 3, 2.4, 2.4, 2.4, 2.2, 2.6, 2.2, 1.8, 2, 1.8, 1.8, 1.7, 1.8, 1.5] as const;

const FIRST_OBSTACLE = 42;
const PATH_DIFFICULTY = 0.5;

const pathSpeed = (z: number): number => 10 + 9 * (1 - Math.exp(-z / 1200));
/** An endless road never stops speeding up: a calm start, a quick rise, then a slow one. */
const freeSpeed = (z: number): number => 9 + 11 * (1 - Math.exp(-z / 2200)) + z / 1600;

const pathWeights = (d: number): number[] => [
  3,
  3,
  2.2,
  1.6 + d,
  1.4 + d,
  1.2,
  d * 3,
  d * 2.2,
  d > 0.25 ? 1.5 : 0,
  d > 0.12 ? 1.8 : 0,
  d > 0.2 ? 1.5 : 0,
  d > 0.3 ? 1.5 : 0,
  d > 0.3 ? 1.4 : 0,
  d > 0.35 ? 1.2 : 0,
  d > 0.4 ? 1 : 0,
];

/** Reads a per-metre array between two whole metres. */
export function sampleAt(values: readonly number[], z: number): number {
  const s = Math.max(0, z);
  const i = Math.min(Math.floor(s), values.length - 2);
  return values[i]! + (values[i + 1]! - values[i]!) * Math.min(1, s - i);
}

/** A road that is generated as the ball rolls. One array item is one metre. */
export class Track {
  readonly road: RoadArrays = {
    curvature: [],
    baseHeight: [],
    height: [],
    x: [],
    y: [],
    heading: [],
  };
  /** 1 where the edge holds the ball, 0 where it can fall off. */
  readonly rails: number[] = [];
  readonly obstacles: Obstacle[] = [];
  readonly sparks: Spark[] = [];
  readonly gates: Gate[] = [];
  readonly biomes: BiomeSpan[] = [];
  length = Infinity;

  /** Separate sequences: the road never depends on how far ahead it was requested. */
  private readonly random: Random;
  private readonly obstacleRandom: Random;
  private readonly biomeRandom: Random;
  private readonly bridges: BridgeBuilder;
  private readonly slope: number[] = [];
  private groupCount = 0;
  private nextObstacle = FIRST_OBSTACLE;
  private lastPattern = -1;
  private hillHeight = 0;
  private fallNow = 0;
  private fallHeight = 0;
  private wavePhase: [number, number] = [0, 0];
  private biomeBag: Biome[] = [];
  private readonly seenPatterns = new Set<number>();

  constructor(readonly options: TrackOptions) {
    this.random = createRandom(hashString(options.seed));
    this.obstacleRandom = createRandom(hashString(`${options.seed}:obstacles`));
    this.biomeRandom = createRandom(hashString(`${options.seed}:biomes`));
    if (options.mode === 'level') this.wavePhase = [this.random() * 6.28, this.random() * 6.28];

    this.addPiece(34, 0, 0, 1);
    let startAngle = 0;
    if (options.mode === 'path') {
      const line = buildRoadLine(options.shape, (z) => this.speedAt(z), this.metres);
      startAngle = line.startAngle;
      this.road.curvature.push(...line.curvature);
      this.dressPath(line.elevation);
    }
    this.bridges = new BridgeBuilder(this.road, startAngle);
    if (options.mode === 'level') this.buildLevel(options.obstacleCount, options.sparkCount);
    else this.ensure(400);
  }

  get crossings(): readonly Crossing[] {
    return this.bridges.crossings;
  }

  /** The first metre right under a crossing. */
  crossedAt(index: number): number {
    return this.bridges.overlaps.get(index)?.[0] ?? index;
  }

  decksAt(metre: number): readonly Deck[] {
    return this.bridges.decksAt(metre);
  }

  private get metres(): number {
    return this.road.curvature.length;
  }

  heightAt(z: number): number {
    return sampleAt(this.road.height, z);
  }

  curvatureAt(z: number): number {
    return sampleAt(this.road.curvature, z);
  }

  /** How much a bridge raises the road here. */
  liftAt(z: number): number {
    return this.heightAt(z) - sampleAt(this.road.baseHeight, z);
  }

  biomeIndexAt(z: number): number {
    const index = this.biomes.findIndex((b) => b.to > z);
    return index < 0 ? this.biomes.length - 1 : index;
  }

  speedAt(z: number): number {
    const { options } = this;
    if (options.mode === 'free') return freeSpeed(z);
    return options.mode === 'path' ? pathSpeed(z) : options.speed;
  }

  /** The speed the road is built for: descents push the ball, so gaps grow and bends open up. */
  private paceAt(z: number): number {
    const slope = this.slope[Math.min(Math.floor(z), this.slope.length - 1)] ?? 0;
    return this.speedAt(z) * 1.25 * (1 + 1.2 * slope);
  }

  private difficultyAt(z: number): number {
    const { options } = this;
    switch (options.mode) {
      case 'free':
        return 1 - Math.exp(-z / 1900);
      case 'level':
        return Math.min(1, options.difficulty + z / 5000);
      case 'path':
        return Math.min(1, PATH_DIFFICULTY * 0.3 + z / 2400);
      case 'tutorial':
        return 0;
    }
  }

  private pickRail(difficulty: number): number {
    const { options } = this;
    const roll = this.random();
    if (options.mode === 'tutorial') return 1;
    if (options.mode === 'level' && options.railsEverywhere) return 1;
    if (options.mode === 'free' && this.metres < 260) return 1;
    const share =
      (options.mode === 'level' ? options.railShare : undefined) ??
      Math.max(0.12, 0.85 - difficulty * 0.9);
    return roll < share ? 1 : 0;
  }

  private addPiece(length: number, turn: number, rise: number, rail: number): void {
    const { options, road } = this;
    const count = Math.ceil(length);
    for (let i = 0; i < count; i++) {
      road.curvature.push((turn / count) * (1 - Math.cos((2 * Math.PI * (i + 0.5)) / count)));
      let wave = 0;
      if (options.mode === 'level') {
        const progress = Math.min(1, this.groupCount / options.obstacleCount);
        this.fallNow += (options.fall * (0.4 + 0.6 * progress) - this.fallNow) * 0.02;
        this.fallHeight -= this.fallNow;
        wave = this.waveAt(road.baseHeight.length, options.difficulty);
      }
      this.slope.push(this.fallNow);
      const eased = (rise * (1 - Math.cos((Math.PI * i) / count))) / 2;
      road.baseHeight.push(this.fallHeight + this.hillHeight + wave + eased);
      this.rails.push(rail);
    }
    this.hillHeight += rise;
  }

  /** Rolling hills of a level: two waves that grow with the difficulty. */
  private waveAt(z: number, difficulty: number): number {
    const [first, second] = this.wavePhase;
    const slow = (0.08 + 0.09 * difficulty) * 15 * Math.sin(z / 15 + first);
    const fast = (0.05 + 0.06 * difficulty) * 7.5 * Math.sin(z / 7.5 + second);
    return smoothstep(20, 70, z) * (slow + fast);
  }

  private addBend(turn: number, rise: number, rail: number): void {
    const n = this.metres;
    const sharpest = Math.min(0.021 + 0.02 * this.difficultyAt(n), 11 / this.paceAt(n) ** 2);
    this.addPiece(Math.max(30, (2 * Math.abs(turn)) / sharpest), turn, rise, rail);
  }

  private addRandomPiece(): void {
    const { random, options } = this;
    const difficulty = this.difficultyAt(this.metres);
    const rail = this.pickRail(difficulty);
    const downhill = options.mode === 'level';
    const kind = random();
    const side = random() < 0.5 ? -1 : 1;
    const rise = (random() - 0.5) * (6 + 6 * difficulty);
    const hillScale = downhill ? 1 + 1.1 * options.difficulty : 1;
    const hill = (random() < 0.5 ? -1 : 1) * (5 + random() * 7) * hillScale;
    if (kind < (downhill ? 0.08 : 0.2)) {
      this.addPiece(24 + random() * 26, 0, 0, rail);
    } else if (kind < (downhill ? 0.56 : 0.42)) {
      const length = Math.max(48, Math.abs(hill) * (downhill ? 5.6 : 7.2));
      this.addPiece(length, 0, hill, rail);
      if (random() < (downhill ? 0.7 : 0.45)) this.addPiece(length, 0, -hill, rail);
    } else if (kind < (downhill ? 0.76 : 0.66)) {
      const turn = side * (0.35 + random() * 0.6 * (0.5 + difficulty));
      this.addBend(turn, rise / 2, rail);
      this.addBend(-turn, -rise / 2, rail);
    } else {
      this.addBend(side * (0.5 + random() * (0.5 + 0.6 * difficulty)), rise * 0.7, rail);
    }
  }

  /** All eight locations come once in a shuffled order, then again in a new one. */
  private nextFreeBiome(last: BiomeSpan | undefined): Biome {
    if (!this.biomeBag.length) {
      const bag = Array.from({ length: BIOME_COUNT }, (_, i) => i as Biome);
      const swap = (i: number, j: number): void => {
        [bag[i], bag[j]] = [bag[j]!, bag[i]!];
      };
      for (let i = bag.length - 1; i > 0; i--) swap(i, Math.floor(this.biomeRandom() * (i + 1)));
      // The Void never opens the run.
      const voidAt = bag.indexOf(Biome.Void);
      if (!last && voidAt < 3) swap(voidAt, 3 + Math.floor(this.biomeRandom() * 5));
      if (last && bag[0] === last.biome) swap(0, 1);
      this.biomeBag = bag;
    }
    return this.biomeBag.shift()!;
  }

  private addBiome(): void {
    const { options, biomes } = this;
    if (options.mode === 'level' || options.mode === 'tutorial') {
      biomes.push({ biome: options.biome, from: -99, to: 1e9 });
      return;
    }
    const last = biomes.at(-1);
    if (options.mode === 'path') {
      const list = options.biomes;
      if (list.length === 1) {
        biomes.push({ biome: list[0]!, from: -99, to: 1e9 });
        return;
      }
      if (list.length > 1) {
        const rounds = Math.max(1, Math.round(this.length / list.length / 300));
        const width = this.length / (list.length * rounds);
        const i = biomes.length;
        biomes.push({ biome: list[i % list.length]!, from: i * width, to: (i + 1) * width });
        return;
      }
    }
    let biome: Biome;
    if (options.mode === 'free') biome = this.nextFreeBiome(last);
    else {
      do biome = Math.floor(this.biomeRandom() * 7) as Biome;
      while (last?.biome === biome);
    }
    const from = last?.to ?? 0;
    biomes.push({ biome, from, to: from + 260 + Math.floor(this.biomeRandom() * 200) });
  }

  private patternWeights(z: number, difficulty: number): readonly number[] {
    const { options } = this;
    if (options.mode === 'level') return options.weights;
    if (options.mode === 'path') return pathWeights(difficulty);
    return FREE_FROM.map((from, i) => {
      if (z < from) return 0;
      return FREE_OFTEN[i]! * (i < 3 ? 1 - 0.6 * difficulty : 1);
    });
  }

  private pickPattern(z: number, difficulty: number): Pattern {
    const weights = this.patternWeights(z, difficulty);
    const sum = weights.reduce((a, b) => a + b, 0);
    const several = weights.filter(Boolean).length > 1;
    let picked: number;
    do {
      let roll = this.obstacleRandom() * sum;
      for (picked = 0; picked < PATTERN_COUNT - 1 && roll > weights[picked]!; picked++) {
        roll -= weights[picked]!;
      }
    } while (picked === this.lastPattern && several);
    if (this.options.mode === 'free') {
      // A new kind is shown as soon as its place on the road comes.
      const fresh = FREE_FROM.findIndex((from, i) => z >= from && !this.seenPatterns.has(i));
      if (fresh >= 0) picked = fresh;
      this.seenPatterns.add(picked);
    }
    this.lastPattern = picked;
    return picked as Pattern;
  }

  private addObstacles(): void {
    this.groupCount++;
    const z = this.nextObstacle;
    const difficulty = this.difficultyAt(z);
    const pace = this.paceAt(z);
    const seconds =
      this.options.mode === 'free'
        ? 1.95 - 0.85 * difficulty - 0.14 * (1 - Math.exp(-z / 9000))
        : 1.8 - 0.72 * difficulty;
    const { obstacles, gap } = placePattern(this.pickPattern(z, difficulty), {
      random: this.obstacleRandom,
      z,
      pace,
      difficulty,
      gap: pace * seconds,
    });
    this.obstacles.push(...obstacles);
    this.nextObstacle += gap;
  }

  private buildLevel(obstacleCount: number, sparkCount: number): void {
    this.length = 1e9;
    let built = 300;
    while (this.groupCount < obstacleCount) {
      this.ensure(built);
      built += 60;
    }
    const last = this.obstacles.at(-1)!;
    this.length = Math.ceil(last.z + last.length + 34);
    this.ensure(this.length + 200);
    this.scatterSparks(sparkCount);
    this.gates.push({ z: this.length, kind: 'finish' });
  }

  /** Sparks lie in the widest free place of every part of the level. */
  private scatterSparks(count: number): void {
    const { obstacles, sparks } = this;
    const span = this.length - 70;
    for (let i = 0; i < count; i++) {
      const from = 40 + (span * i) / count;
      const to = 40 + (span * (i + 1)) / count;
      let z = (from + to) / 2;
      let widest = 0;
      for (let n = 0; n < obstacles.length - 1; n++) {
        const start = obstacles[n]!.z + obstacles[n]!.length;
        const end = obstacles[n + 1]!.z;
        if (start > from && end < to && end - start > widest) {
          widest = end - start;
          z = (start + end) / 2;
        }
      }
      const side = this.random() < 0.5 ? -1 : 1;
      sparks.push({ z, x: side * (1 + this.random() * 1.5), taken: false });
    }
  }

  private dressPath(elevation: readonly number[]): void {
    this.road.baseHeight.push(...buildElevation(elevation, this.random));
    this.hillHeight = this.road.baseHeight.at(-1)!;
    let left = 0;
    let rail = 1;
    for (let i = 0; i < elevation.length; i++) {
      if (left-- <= 0) {
        left = 40 + this.random() * 50;
        rail = i < 90 || this.random() < 0.72 ? 1 : 0;
      }
      this.rails.push(rail);
    }
    this.length = this.metres;
    const gates = [
      [0.25, 'quarter'],
      [0.5, 'half'],
      [0.75, 'lastQuarter'],
      [1, 'finish'],
    ] as const;
    for (const [share, kind] of gates) {
      this.gates.push({ z: Math.round(this.length * share), kind });
    }
  }

  /** Builds the road at least up to this metre. */
  ensure(metre: number): void {
    const { options, biomes } = this;
    const target = clamp(metre, 0, this.length + 200);
    this.bridges.commit();
    while (this.metres < target) {
      this.addRandomPiece();
      this.bridges.commit();
    }
    while (!biomes.length || biomes.at(-1)!.to < target) this.addBiome();
    if (options.mode === 'tutorial') return;
    const end = Math.min(target - 30, this.length - 45);
    const limit = options.mode === 'level' ? options.obstacleCount : Infinity;
    while (this.nextObstacle < end && this.groupCount < limit) this.addObstacles();
  }
}
