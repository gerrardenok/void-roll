import { clamp, mix, smoothstep, wrapAngle } from './math';
import type { Random } from './random';
import type { PathShape, Point } from './types';

type MutablePoint = [number, number, number];

const MAX_LENGTH = 3600;
const ATTEMPTS = 7;

export interface RoadLine {
  startAngle: number;
  curvature: number[];
  elevation: number[];
}

interface Attempt extends RoadLine {
  length: number;
  /** The farthest the road gets from the line; huge when it missed the end. */
  offset: number;
  ok: boolean;
}

function cumulativeLength(points: readonly Point[]): number[] {
  const result = [0];
  for (let i = 1; i < points.length; i++) {
    const [ax, ay] = points[i - 1]!;
    const [bx, by] = points[i]!;
    result.push(result[i - 1]! + Math.hypot(bx - ax, by - ay));
  }
  return result;
}

/** Returns a point of the polyline by the distance walked along it. */
function createSampler(points: readonly Point[], cumulative: readonly number[]) {
  let j = 0;
  return (distance: number): MutablePoint => {
    while (j > 0 && cumulative[j]! > distance) j--;
    while (j < points.length - 2 && cumulative[j + 1]! < distance) j++;
    const span = cumulative[j + 1]! - cumulative[j]! || 1;
    const share = clamp((distance - cumulative[j]!) / span, 0, 1);
    const a = points[j]!;
    const b = points[j + 1]!;
    return [mix(a[0], b[0], share), mix(a[1], b[1], share), mix(a[2], b[2], share)];
  };
}

/** Rounds the corners of the line to the width of a turn. The ends stay in place. */
function soften(points: readonly Point[], length: number): MutablePoint[] {
  const cumulative = cumulativeLength(points);
  const total = cumulative.at(-1)!;
  const count = Math.ceil(length / 4);
  const sample = createSampler(points, cumulative);
  let line = Array.from({ length: count + 1 }, (_, i) => sample((total * i) / count));
  for (let pass = 0; pass < 2; pass++) {
    const source = line;
    line = source.map((_, i) => {
      const reach = Math.min(5, i, count - i);
      const sum: MutablePoint = [0, 0, 0];
      for (let k = i - reach; k <= i + reach; k++) {
        const p = source[k]!;
        sum[0] += p[0];
        sum[1] += p[1];
        sum[2] += p[2];
      }
      const n = 2 * reach + 1;
      return [sum[0] / n, sum[1] / n, sum[2] / n];
    });
  }
  return line;
}

/** A scribble that turns back at every step has nothing left after the rounding. */
export function canBeRoad({ points, length }: PathShape): boolean {
  const rounded = cumulativeLength(soften(points, length)).at(-1)!;
  return rounded > cumulativeLength(points).at(-1)! * 0.02;
}

/** Drives a virtual car along the line and writes down the smooth road it leaves. */
function follow(
  points: readonly Point[],
  length: number,
  speedAt: (z: number) => number,
  firstIndex: number,
): Attempt {
  const cumulative = cumulativeLength(points);
  const scale = length / (cumulative.at(-1)! || 1);
  const sample = createSampler(points, cumulative);
  const origin = points[0]!;
  const at = (distance: number): MutablePoint => {
    const p = sample(distance / scale);
    return [(p[0] - origin[0]) * scale, (p[1] - origin[1]) * scale, p[2]];
  };
  const first = at(Math.min(14, length));
  const startAngle = Math.atan2(first[0], first[1]);
  const curvature: number[] = [];
  const elevation: number[] = [];
  let angle = startAngle;
  let x = 0;
  let y = 0;
  let turn = 0;
  let target = 0;
  let offset = 0;
  let ok = false;

  for (let i = 0; i < length * 1.35; i++) {
    const maxTurn = Math.min(0.05, 20 / (speedAt(firstIndex + i) * 1.25) ** 2);
    const radius = 1 / maxTurn;
    let point = at(target);
    const passed = (): boolean => {
      const dx = point[0] - x;
      const dy = point[1] - y;
      const forward = dx * Math.sin(angle) + dy * Math.cos(angle);
      const side = Math.abs(dx * Math.cos(angle) - dy * Math.sin(angle));
      // A point inside the turning circle cannot be reached, so the next one is taken.
      return Math.hypot(dx, dy) < 15 || Math.hypot(side - radius, forward) < radius * 0.93;
    };
    while (target < length && passed()) {
      target += 0.5;
      point = at(target);
    }
    const dx = point[0] - x;
    const dy = point[1] - y;
    const left = Math.hypot(dx, dy);
    if (target >= length && (left < 5 || passed())) {
      ok = left < 18;
      break;
    }
    if (i % 6 === 0) {
      let nearest = 1e9;
      for (let u = Math.max(0, target - 34); u <= Math.min(length, target + 4); u += 3) {
        const p = at(u);
        nearest = Math.min(nearest, Math.hypot(p[0] - x, p[1] - y));
      }
      offset = Math.max(offset, nearest);
    }
    const error = wrapAngle(Math.atan2(dx, dy) - angle);
    let wanted = clamp((2 * Math.sin(error)) / Math.max(8, left), -maxTurn, maxTurn);
    if (target >= length && left < 9) wanted = 0;
    else if (Math.abs(error) > Math.PI / 2) wanted = Math.sign(error) * maxTurn;
    turn += (wanted - turn) * 0.16;
    angle += turn;
    x += Math.sin(angle);
    y += Math.cos(angle);
    curvature.push(turn);
    elevation.push(point[2]);
  }
  return {
    startAngle,
    curvature,
    elevation,
    length,
    offset: ok ? offset : 1e4 + offset,
    ok: ok && offset < Math.max(16, length * 0.022),
  };
}

/** Turns a drawn line into a road. A tight drawing gets a longer road, so that it fits. */
export function buildRoadLine(
  shape: PathShape,
  speedAt: (z: number) => number,
  firstIndex: number,
): RoadLine {
  let best: Attempt | null = null;
  let length = shape.length;
  for (let i = 0; i < ATTEMPTS; i++) {
    const attempt = follow(soften(shape.points, length), length, speedAt, firstIndex);
    if (!best || attempt.offset / length < best.offset / best.length) best = attempt;
    if (attempt.ok || length >= MAX_LENGTH) break;
    length = Math.min(MAX_LENGTH, length * 1.25);
  }
  return best!;
}

/** Heights of a drawn road: its own when it has them, otherwise gentle hills. */
export function buildElevation(elevation: readonly number[], random: Random): number[] {
  const count = elevation.length;
  const smooth = elevation.map((_, i) => {
    let sum = 0;
    let n = 0;
    for (let k = Math.max(0, i - 12); k <= Math.min(count - 1, i + 12); k++, n++) {
      sum += elevation[k]!;
    }
    return sum / n;
  });
  let low = Infinity;
  let high = -Infinity;
  for (const h of smooth) {
    low = Math.min(low, h);
    high = Math.max(high, h);
  }
  const phase1 = random() * 6;
  const phase2 = random() * 6;
  if (high - low > 4) {
    let steepest = 1e-6;
    for (let i = 10; i < count; i++) {
      steepest = Math.max(steepest, Math.abs(smooth[i]! - smooth[i - 10]!) / 10);
    }
    const scale = Math.min(0.2 / steepest, 34 / (high - low));
    return smooth.map((h) => (h - smooth[0]!) * scale);
  }
  const hill = (i: number): number =>
    2.6 * Math.sin(i / 47 + phase1) + 1.5 * Math.sin(i / 21 + phase2);
  return smooth.map((_, i) => (hill(i) - hill(0)) * smoothstep(0, 60, i));
}
