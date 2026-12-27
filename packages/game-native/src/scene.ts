import { updateObstacle } from '@void-roll/level-generator';
import type { Biome, Obstacle, Simulation } from '@void-roll/level-generator';

/** Layout of the scene buffer. Keep in step with cpp/SceneLayout.h. */
export const SceneHeader = {
  Time: 0,
  DeltaTime: 1,
  Loading: 2,
  Progress: 3,
  Distance: 4,
  BallX: 5,
  BallHeight: 6,
  Speed: 7,
  Crashed: 8,
  Falling: 9,
  FirstPerson: 10,
  Running: 11,
  ReducedMotion: 12,
  Lean: 13,
  FreeShare: 14,
  CloseUp: 15,
  BallPattern: 16,
  DarkSecondColor: 17,
  Roll: 18,
  FirstMetre: 27,
  MetreCount: 28,
  BiomeCount: 29,
  ObstacleCount: 30,
  GateCount: 31,
  SparkCount: 32,
  DeckCount: 33,
  Holiday: 34,
  Size: 35,
} as const;

/** Particle bursts. Keep in step with the Burst enum in cpp/AsciiRenderer.h. */
export const Burst = { Spark: 0, Debris: 1, RailSparks: 2, Dust: 3, Confetti: 4 } as const;
export type Burst = (typeof Burst)[keyof typeof Burst];

/** What a cell shows. Keep in step with the Part enum in cpp/AsciiRenderer.h. */
export const Part = {
  Sky: 0,
  Road: 1,
  Edge: 2,
  Obstacle: 3,
  Land: 4,
  Structure: 5,
  Ball: 6,
  Particle: 7,
} as const;
export type Part = (typeof Part)[keyof typeof Part];

/** The number in the last byte of a cell. */
export const materialOf = (biome: Biome, part: Part): number =>
  biome * Object.keys(Part).length + part;

const METRES_BEHIND = 12;
const METRES_AHEAD = 140;
const VIEW_DISTANCE = 125;
const INITIAL_CAPACITY = 4096;

export interface SceneView {
  /** Seconds. */
  time: number;
  deltaTime: number;
  firstPerson: boolean;
  /** The player rolls, not the demo behind the menu. */
  running: boolean;
  reducedMotion: boolean;
  /** How much the horizon is turned against the tilt of the phone, radians. */
  lean: number;
  /** Share of the screen height that the menu leaves free. */
  freeShare: number;
  /** The camera comes closer to show the ball. */
  closeUp: boolean;
  ballPattern: number;
  darkSecondColor: boolean;
  /** Snow, lamps and dressed trees of the New Year. */
  holiday?: boolean;
}

/** Writes everything the renderer needs for a frame into one reusable buffer. */
export class SceneWriter {
  private before: Simulation | null = null;
  private moment: number[] = [];
  private data = new Float64Array(INITIAL_CAPACITY);
  private size = 0;

  get buffer(): ArrayBuffer {
    return this.data.buffer as ArrayBuffer;
  }

  get length(): number {
    return this.size;
  }

  /** Metres per second, of the scene written last. */
  get speed(): number {
    return this.data[SceneHeader.Speed]!;
  }

  /**
   * Seconds for the characters that change on their own. They stand still when the player asked
   * for less motion. Starts over before the shader runs out of digits.
   */
  get glyphTime(): number {
    if (this.data[SceneHeader.ReducedMotion]) return 0;
    return this.data[SceneHeader.Time]! % 400;
  }

  writeLoading(view: SceneView, progress: number): void {
    this.data.fill(0, 0, SceneHeader.Size);
    this.size = SceneHeader.Size;
    this.writeView(view);
    this.data[SceneHeader.Loading] = 1;
    this.data[SceneHeader.Progress] = progress;
  }

  /** The New Year greeting: a dressed tree under the snow and the ball beside it. */
  writeGreeting(view: SceneView): void {
    this.writeLoading({ ...view, holiday: true }, 0);
    this.data[SceneHeader.Loading] = 2;
  }

  /** Call before a step of the physics, so that a frame can show a moment between two steps. */
  remember(sim: Simulation): void {
    this.before = sim;
    this.moment = [sim.distance, sim.x, sim.height, ...sim.roll];
  }

  /**
   * Share: how far the frame is from the last remembered moment to the present one. The steps of the
   * physics do not fall evenly on the frames, and without it the world would move in jerks.
   */
  writeGame(view: SceneView, sim: Simulation, share = 1): void {
    const { data } = this;
    data.fill(0, 0, SceneHeader.Size);
    this.size = SceneHeader.Size;
    this.writeView(view);
    const { moment } = this;
    const known = this.before === sim;
    const between = (i: number, value: number): number =>
      known ? moment[i]! + (value - moment[i]!) * share : value;
    data[SceneHeader.Distance] = between(0, sim.distance);
    data[SceneHeader.BallX] = between(1, sim.x);
    data[SceneHeader.BallHeight] = between(2, sim.height);
    data[SceneHeader.Speed] = sim.speed;
    data[SceneHeader.Crashed] = Number(sim.crash !== null);
    data[SceneHeader.Falling] = Number(sim.falling);
    sim.roll.forEach((value, i) => {
      data[SceneHeader.Roll + i] = between(3 + i, value);
    });
    const first = Math.max(0, Math.floor(sim.distance) - METRES_BEHIND);
    sim.track.ensure(first + METRES_BEHIND + METRES_AHEAD);
    const last = Math.min(sim.track.road.height.length, first + METRES_BEHIND + METRES_AHEAD);
    this.writeRoad(sim, first, last);
    this.writeBiomes(sim, first, last);
    this.writeObstacles(sim);
    this.writeMarks(sim);
    this.writeDecks(sim, first, last);
  }

  private writeView(view: SceneView): void {
    const { data } = this;
    data[SceneHeader.Time] = view.time;
    data[SceneHeader.DeltaTime] = view.deltaTime;
    data[SceneHeader.FirstPerson] = Number(view.firstPerson);
    data[SceneHeader.Running] = Number(view.running);
    data[SceneHeader.ReducedMotion] = Number(view.reducedMotion);
    data[SceneHeader.Lean] = view.lean;
    data[SceneHeader.FreeShare] = view.freeShare;
    data[SceneHeader.CloseUp] = Number(view.closeUp);
    data[SceneHeader.BallPattern] = view.ballPattern;
    data[SceneHeader.DarkSecondColor] = Number(view.darkSecondColor);
    data[SceneHeader.Holiday] = Number(view.holiday ?? false);
  }

  private reserve(count: number): number {
    const start = this.size;
    this.size += count;
    if (this.size > this.data.length) {
      const larger = new Float64Array(Math.max(this.size, this.data.length * 2));
      larger.set(this.data);
      this.data = larger;
    }
    return start;
  }

  private writeRoad(sim: Simulation, first: number, last: number): void {
    const { road, rails } = sim.track;
    const count = last - first;
    const start = this.reserve(count * 4);
    const { data } = this;
    data[SceneHeader.FirstMetre] = first;
    data[SceneHeader.MetreCount] = count;
    for (let i = 0; i < count; i++) {
      const metre = first + i;
      const height = road.height[metre]!;
      data[start + i] = height;
      data[start + count + i] = height - road.baseHeight[metre]!;
      data[start + count * 2 + i] = road.curvature[metre]!;
      data[start + count * 3 + i] = rails[metre] ?? 1;
    }
  }

  private writeBiomes(sim: Simulation, first: number, last: number): void {
    // The next spans too: the sky changes long before the Void begins.
    const near = sim.track.biomes.filter((b) => b.to > first - 40 && b.from < last + 300);
    this.data[SceneHeader.BiomeCount] = near.length;
    for (const { biome, from, to } of near) this.append(biome, from, to);
  }

  private writeObstacles(sim: Simulation): void {
    const from = sim.distance - METRES_BEHIND;
    const to = sim.distance + VIEW_DISTANCE;
    let count = 0;
    for (const o of sim.track.obstacles) {
      if (o.z > to) break;
      if (o.z + o.length < from) continue;
      updateObstacle(o, sim.distance, sim.time);
      this.writeObstacle(o);
      count++;
    }
    this.data[SceneHeader.ObstacleCount] = count;
  }

  private writeObstacle(o: Obstacle): void {
    const start = this.reserve(8);
    const { data } = this;
    data[start] = o.type;
    data[start + 1] = o.z;
    data[start + 2] = o.length;
    data[start + 3] = Number(o.full);
    data[start + 4] = o.liveLeft;
    data[start + 5] = o.liveRight;
    data[start + 6] = o.liveZ;
    data[start + 7] = o.liveHeight;
  }

  private writeMarks(sim: Simulation): void {
    const visible = (z: number): boolean =>
      z > sim.distance - METRES_BEHIND && z < sim.distance + VIEW_DISTANCE;
    const gates = sim.track.gates.filter((g) => visible(g.z));
    const sparks = sim.track.sparks.filter((s) => !s.taken && visible(s.z));
    this.data[SceneHeader.GateCount] = gates.length;
    this.data[SceneHeader.SparkCount] = sparks.length;
    for (const { z } of gates) this.append(z);
    for (const { z, x } of sparks) this.append(z, x);
  }

  private writeDecks(sim: Simulation, first: number, last: number): void {
    let count = 0;
    if (sim.track.crossings.length) {
      for (let metre = first; metre < last; metre++) {
        for (const { left, right, height } of sim.track.decksAt(metre)) {
          this.append(metre, left, right, height);
          count++;
        }
      }
    }
    this.data[SceneHeader.DeckCount] = count;
  }

  private append(...values: number[]): void {
    const start = this.reserve(values.length);
    this.data.set(values, start);
  }
}
