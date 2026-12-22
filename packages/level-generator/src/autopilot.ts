import { clamp } from './math';
import { isPit } from './obstacles';
import type { Simulation } from './simulation';
import { ObstacleType } from './types';
import type { Obstacle } from './types';

type Interval = readonly [from: number, to: number];

/** Where a sliding wall will be around the moment of the meeting. */
function reach(o: Obstacle): [number, number] {
  if (o.type !== ObstacleType.SlidingWall) return [0, 0];
  const shifts = [0.5, -0.6, -1.8].map((e) => o.amplitude * Math.sin(o.phase + e * 0.14));
  return [Math.min(...shifts), Math.max(...shifts)];
}

function marginOf(o: Obstacle): number {
  if (isPit(o)) return 0.1;
  return o.type === ObstacleType.Boulder ? 0.75 : 0.62;
}

/** Cuts the obstacle out of the free lanes. */
function subtract(lanes: readonly Interval[], o: Obstacle): Interval[] {
  const [low, high] = reach(o);
  const left = o.left + low - marginOf(o);
  const right = o.right + high + marginOf(o);
  const result: Interval[] = [];
  for (const [from, to] of lanes) {
    if (left > from) result.push([from, Math.min(to, left)]);
    if (right < to) result.push([Math.max(from, right), to]);
  }
  return result.filter(([from, to]) => to - from > 0.05);
}

interface View {
  lanes: readonly Interval[];
  nearest: number;
  jump: boolean;
}

function lookAhead(sim: Simulation): View {
  let lanes: readonly Interval[] = [[-3, 3]];
  let group = Infinity;
  let nearest = Infinity;
  for (const o of sim.track.obstacles) {
    const ahead = o.z - sim.distance;
    if (ahead + o.length < -0.3 || o.type === ObstacleType.Beam) continue;
    if (ahead > sim.speed * 1.15 + 2) break;
    nearest = Math.min(nearest, ahead);
    if (ahead > group + 2.2) break;
    const free = subtract(lanes, o);
    if (!free.length) {
      return { lanes, nearest, jump: ahead < sim.speed * (isPit(o) ? 0.12 : 0.27) };
    }
    lanes = free;
    group = ahead;
  }
  return { lanes, nearest, jump: false };
}

/** Nearest comfortable place among the free lanes. */
function pickPlace(sim: Simulation, lanes: readonly Interval[]): number {
  let best = sim.x * 0.8;
  let shortest = Infinity;
  for (const [from, to] of lanes) {
    const middle = (from + to) / 2;
    const place = clamp(sim.x * 0.8, Math.min(from + 0.15, middle), Math.max(to - 0.15, middle));
    const way = Math.abs(place - sim.x);
    if (way < shortest) {
      shortest = way;
      best = place;
    }
  }
  return best;
}

/** Steers the demo behind the menu and proves that levels are passable. */
export function autopilot(sim: Simulation, collectSparks = false): number {
  const { track, distance, speed } = sim;
  const grip = track.options.mode === 'path' ? 0.2 : 0.36;
  const hold = track.curvatureAt(distance + 1) * speed ** 2 * grip;
  const view = lookAhead(sim);
  let place = pickPlace(sim, view.lanes);
  if (collectSparks) {
    const spark = track.sparks.find((s) => !s.taken && s.z > distance - 0.5);
    const ahead = spark ? spark.z - distance : Infinity;
    if (spark && ahead < speed && ahead < view.nearest) place = clamp(spark.x, -3, 3);
  }
  if (view.jump && !sim.airborne) sim.jump();
  return clamp(((place - sim.x) * 7 + hold) / (6.2 + speed * 0.18), -1, 1);
}
