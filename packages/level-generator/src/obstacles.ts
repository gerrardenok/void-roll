import { clamp, smoothstep } from './math';
import type { Random } from './random';
import { ObstacleType, Pattern } from './types';
import type { Obstacle } from './types';

const TAU = 2 * Math.PI;
const WALL_LENGTH = 1.25;
const PIT_LENGTH = 2.3;
const ROAD_HALF = 4;

export const isPit = (obstacle: Obstacle): boolean =>
  obstacle.type === ObstacleType.Pit || obstacle.type === ObstacleType.Trapdoor;

type ObstacleInit = Pick<Obstacle, 'type' | 'left' | 'right' | 'z'> & Partial<Obstacle>;

export function createObstacle(init: ObstacleInit): Obstacle {
  const { type, left, right, z } = init;
  return {
    length: type === ObstacleType.Pit ? PIT_LENGTH : WALL_LENGTH,
    full: left <= -ROAD_HALF && right >= ROAD_HALF && type !== ObstacleType.Beam,
    phase: 0,
    period: 1,
    amplitude: 0,
    room: 0,
    liveLeft: left,
    liveRight: right,
    liveZ: z,
    liveHeight: 0,
    ...init,
  };
}

const WALL_HEIGHT = 1.32;
const BOULDER_HEIGHT = 1.5;

/** Computes the shape of an obstacle for the ball position and time. */
export function updateObstacle(o: Obstacle, distance: number, time: number): void {
  o.liveLeft = o.left;
  o.liveRight = o.right;
  o.liveZ = o.z;
  o.liveHeight = isPit(o) ? -9 : WALL_HEIGHT;
  switch (o.type) {
    case ObstacleType.SlidingWall: {
      const shift = o.amplitude * Math.sin(o.phase + (o.z - distance) * 0.14);
      o.liveLeft += shift;
      o.liveRight += shift;
      break;
    }
    case ObstacleType.Trapdoor: {
      const open = smoothstep(-0.3, 0.35, Math.sin((TAU * time) / o.period + o.phase));
      o.liveLeft = -ROAD_HALF * open;
      o.liveRight = ROAD_HALF * open;
      break;
    }
    case ObstacleType.Riser:
      o.liveHeight =
        WALL_HEIGHT * smoothstep(-0.4, 0.3, Math.sin((TAU * time) / o.period + o.phase));
      break;
    case ObstacleType.Boulder:
      o.liveHeight = BOULDER_HEIGHT;
      o.liveZ += clamp((o.z - distance) * 0.8, 0, o.room);
      break;
    case ObstacleType.Pit:
    case ObstacleType.Wall:
    case ObstacleType.Beam:
      break;
  }
}

export interface PatternContext {
  random: Random;
  /** Where the pattern starts. */
  z: number;
  /** Speed the road is built for, m/s. */
  pace: number;
  difficulty: number;
  /** Free road after the pattern before it is adjusted. */
  gap: number;
}

export interface PlacedPattern {
  obstacles: Obstacle[];
  /** Distance to the next pattern. */
  gap: number;
}

type Place = (
  type: ObstacleType,
  left: number,
  right: number,
  offset?: number,
  length?: number,
  extra?: Partial<Obstacle>,
) => void;

interface Builder extends PatternContext {
  place: Place;
  /** -1 or 1: the side of the road the pattern leans to. */
  side: number;
  /** An edge-to-point span on the chosen side. */
  span: (inner: number) => [number, number];
}

const boulderLimits = (center: number): [number, number] => [
  Math.max(-ROAD_HALF, center - 1.3),
  Math.min(ROAD_HALF, center + 1.3),
];

/** Every builder places its obstacles and returns the gap to the next pattern. */
const BUILDERS: Record<Pattern, (b: Builder) => number> = {
  [Pattern.SideWall]: ({ random, place, span, gap }) => {
    place(ObstacleType.Wall, ...span(0.2 + random() * 1.1));
    return gap;
  },
  [Pattern.EdgePit]: ({ random, place, span, gap }) => {
    const edges = span(0.3 + random());
    place(ObstacleType.Pit, ...edges, 0, 2.5 + random() * 3);
    return gap;
  },
  [Pattern.CenterWall]: ({ random, place, gap }) => {
    const left = -1.5 - random() * 0.4;
    place(ObstacleType.Wall, left, 1.5 + random() * 0.4);
    return gap;
  },
  [Pattern.FullWall]: ({ place, gap, pace }) => {
    place(ObstacleType.Wall, -4, 4);
    return gap + pace * 0.45;
  },
  [Pattern.Chasm]: ({ random, place, gap, pace, difficulty }) => {
    place(ObstacleType.Pit, -4, 4, 0, 2.2 + random() * pace * (0.12 + 0.2 * difficulty));
    return gap + pace * 0.5;
  },
  [Pattern.Gate]: ({ random, place, gap }) => {
    const center = (random() - 0.5) * 3;
    place(ObstacleType.Wall, -4, center - 1.5);
    place(ObstacleType.Wall, center + 1.5, 4);
    return gap;
  },
  [Pattern.Slalom]: ({ place, span, side, gap, pace }) => {
    const step = pace * 0.95;
    place(ObstacleType.Wall, ...span(0.6));
    place(ObstacleType.Wall, side < 0 ? -0.6 : -4, side < 0 ? 4 : 0.6, step);
    return gap + step;
  },
  [Pattern.SlidingWall]: ({ random, place, gap }) => {
    const extra = { phase: random() * 6.28, amplitude: 2.6 };
    place(ObstacleType.SlidingWall, -1.2, 1.2, 0, WALL_LENGTH, extra);
    return gap;
  },
  [Pattern.NarrowBridge]: ({ random, place, gap }) => {
    const center = (random() - 0.5) * 3;
    const length = 6 + random() * 7;
    place(ObstacleType.Pit, -4, center - 1.35, 0, length);
    place(ObstacleType.Pit, center + 1.35, 4, 0, length);
    return gap + length;
  },
  // A low beam bans jumping: the obstacle under it has to be steered around.
  [Pattern.LowBeam]: ({ random, place, span, gap, pace }) => {
    if (random() < 0.65) {
      place(ObstacleType.Beam, -4, 4, 0.4, 0.5);
      if (random() < 0.6) place(ObstacleType.Wall, ...span(0.1 + random() * 0.9));
      else place(ObstacleType.Wall, -1.5, 1.5);
      return gap;
    }
    for (let i = 0; i < 3; i++) place(ObstacleType.Beam, -4, 4, i * pace * 0.35, 0.5);
    return gap + pace * 0.7;
  },
  // Trapdoors and risers run on a clock, but both can always be jumped.
  [Pattern.Trapdoor]: ({ random, place, gap, pace }) => {
    const length = 2.6 + random() * 1.4;
    const extra = { period: 1.5 + random() * 0.9, phase: random() * 6.28 };
    place(ObstacleType.Trapdoor, -4, 4, 0, length, extra);
    return gap + pace * 0.45;
  },
  [Pattern.Riser]: ({ random, place, gap, pace }) => {
    const extra = { period: 1.4 + random() * 0.9, phase: random() * 6.28 };
    place(ObstacleType.Riser, -4, 4, 0, WALL_LENGTH, extra);
    return gap + pace * 0.45;
  },
  [Pattern.Boulder]: ({ random, place, gap }) => {
    const limits = boulderLimits((random() - 0.5) * 4);
    const wide = gap * 1.2;
    place(ObstacleType.Boulder, ...limits, 0, 1.6, { room: wide * 0.55 });
    return wide;
  },
  [Pattern.MovingGate]: ({ random, place, gap }) => {
    const extra = { phase: random() * 6.28, amplitude: 1.5 };
    place(ObstacleType.SlidingWall, -12, -1.55, 0, WALL_LENGTH, extra);
    place(ObstacleType.SlidingWall, 1.55, 12, 0, WALL_LENGTH, extra);
    return gap;
  },
  [Pattern.TwinBoulders]: ({ place, side, gap }) => {
    const wide = gap * 1.25;
    for (const center of side < 0 ? [-2.7, 0] : [0, 2.7]) {
      place(ObstacleType.Boulder, ...boulderLimits(center), 0, 1.6, { room: wide * 0.55 });
    }
    return wide;
  },
};

export function placePattern(pattern: Pattern, context: PatternContext): PlacedPattern {
  const obstacles: Obstacle[] = [];
  const side = context.random() < 0.5 ? -1 : 1;
  const gap = BUILDERS[pattern]({
    ...context,
    side,
    span: (inner) => (side < 0 ? [-ROAD_HALF, inner] : [-inner, ROAD_HALF]),
    place: (type, left, right, offset = 0, length, extra) => {
      const size = length === undefined ? {} : { length };
      obstacles.push(
        createObstacle({ type, left, right, z: context.z + offset, ...size, ...extra }),
      );
    },
  });
  return { obstacles, gap };
}
