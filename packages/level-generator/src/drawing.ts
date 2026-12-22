import { clamp } from './math';
import type { PathShape, Point } from './types';

const MAX_POINTS = 300;
/** A shorter line is taken for an accidental touch. */
export const MIN_DRAWING = 60;

export type ScreenPoint = readonly [x: number, y: number];

/** Keeps at most `limit` points, evenly spaced. */
export function thin<T>(points: readonly T[], limit: number): readonly T[] {
  if (points.length <= limit) return points;
  return Array.from(
    { length: limit },
    (_, i) => points[Math.round((i * (points.length - 1)) / (limit - 1))]!,
  );
}

export function polylineLength(points: readonly (readonly number[])[]): number {
  let length = 0;
  for (let i = 1; i < points.length; i++) {
    length += Math.hypot(points[i]![0]! - points[i - 1]![0]!, points[i]![1]! - points[i - 1]![1]!);
  }
  return length;
}

const round4 = (value: number): number => Number(value.toFixed(4));

/** Turns a line drawn on a pad of the given width into a track shape. */
export function shapeFromDrawing(line: readonly ScreenPoint[], width: number): PathShape | null {
  const length = polylineLength(line);
  if (length < MIN_DRAWING) return null;
  const points = thin(line, MAX_POINTS).map(([x, y]): Point => [
    round4(x / width),
    round4(-y / width),
    0,
  ]);
  return { points, length: clamp(Math.round((length / width) * 650), 400, 2400) };
}

function distanceToChord(a: Point, b: Point, p: Point): number {
  const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
  if (!length) return Math.hypot(p[0] - a[0], p[1] - a[1]);
  return Math.abs((b[0] - a[0]) * (a[1] - p[1]) - (a[0] - p[0]) * (b[1] - a[1])) / length;
}

/** Drops the points that are closer to a straight line than the tolerance. */
export function simplify(points: readonly Point[], tolerance: number): readonly Point[] {
  if (points.length < 3) return points;
  const a = points[0]!;
  const b = points.at(-1)!;
  let farthest = 0;
  let index = 0;
  for (let i = 1; i < points.length - 1; i++) {
    const p = points[i]!;
    const share = i / (points.length - 1);
    const heightError = Math.abs(p[2] - a[2] - (b[2] - a[2]) * share) * 4;
    const error = Math.max(distanceToChord(a, b, p), heightError);
    if (error > farthest) {
      farthest = error;
      index = i;
    }
  }
  if (farthest <= tolerance) return [a, b];
  return [
    ...simplify(points.slice(0, index + 1), tolerance).slice(0, -1),
    ...simplify(points.slice(index), tolerance),
  ];
}
