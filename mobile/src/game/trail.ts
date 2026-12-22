import type { Simulation, Track } from '@void-roll/level-generator';

/** A road from above, ready to be drawn at any size. */
export interface RoadPlan {
  points: [number, number][];
  /** Only the part that was rolled is known. */
  walked: boolean;
  /** Metres between two points. */
  step: number;
  gates: number[];
  crossings: { index: number; level: number }[];
}

const STEP_METRES = 4;
const MAX_METRES = 4000;
const TRAIL_POINTS = 140;

export function planOf(track: Track): RoadPlan {
  const length = Math.min(track.length, MAX_METRES);
  track.ensure(length);
  const { x, y, height } = track.road;
  const points: [number, number][] = [];
  for (let i = 0; i < length; i += STEP_METRES) points.push([x[i]!, -y[i]!]);
  return {
    points,
    walked: false,
    step: STEP_METRES,
    gates: track.gates.filter((g) => g.kind !== 'finish').map((g) => g.z),
    crossings: track.crossings.map(({ index, level }) => {
      const other = track.crossedAt(index);
      // The gap is cut around the upper road, wherever it is along the track.
      const upper = other !== undefined && height[index]! < height[other]! ? other : index;
      return { index: Math.round(upper / STEP_METRES), level };
    }),
  };
}

/** The road from the start to the ball. */
export function trailOf(sim: Simulation): [number, number][] {
  const end = Math.floor(sim.distance);
  const step = Math.max(STEP_METRES, Math.ceil(end / TRAIL_POINTS));
  const { x, y } = sim.track.road;
  const points: [number, number][] = [];
  for (let i = 0; i <= end; i += step) points.push([Math.round(x[i]!), -Math.round(y[i]!)]);
  if (points.length < 2) points.push([points[0]![0], points[0]![1] - 1]);
  return points;
}

export const planOfTrail = (points: [number, number][]): RoadPlan => ({
  points,
  walked: true,
  step: STEP_METRES,
  gates: [],
  crossings: [],
});
