import { polylineLength, simplify, thin } from './drawing';
import { clamp } from './math';
import { hashString } from './random';
import { canBeRoad } from './roadLine';
import { BIOME_NAMES } from './types';
import type { Biome, BiomeName, PathShape, Point } from './types';

// Both are built into Hermes, browsers and Node.js.
declare function btoa(bytes: string): string;
declare function atob(base64: string): string;

/** Tunes a path can carry. The order is part of saved data. */
export const TUNE_NAMES = ['By location', 'Pulse', 'Drift', 'Arcade', 'Deep'] as const;
export type Tune = 0 | 1 | 2 | 3 | 4;

export const MAX_SCENERY = 3;
const FORMAT = 1;
const SIZE = 6000;
const MAX_LINK_POINTS = 400;
const MAX_CODE_LENGTH = 20_000;

export interface SharedTrack {
  id: string;
  author: string;
  name: string;
  from: string;
  version: number;
  created: string;
  updated: string;
  scenery: Biome[];
  tune: Tune | null;
  shape: PathShape;
}

export type ShareErrorCode = 'damaged' | 'newer';

export class ShareCodeError extends Error {
  constructor(readonly code: ShareErrorCode) {
    super(`Track link is ${code}`);
    this.name = 'ShareCodeError';
  }
}

/** An id made of the shape itself: the same line always gives the same id. */
export const shapeId = (points: readonly Point[]): string =>
  hashString(JSON.stringify(points)).toString(36);

function utf8Encode(text: string): string {
  return encodeURIComponent(text).replace(/%([0-9A-F]{2})/g, (_, hex: string) =>
    String.fromCharCode(Number.parseInt(hex, 16)),
  );
}

function utf8Decode(bytes: string): string {
  const escaped = Array.from(
    bytes,
    (c) => `%${c.charCodeAt(0).toString(16).padStart(2, '0')}`,
  ).join('');
  return decodeURIComponent(escaped);
}

/** Base64 where + and / are written as -a and -b, so the code is safe in any link. */
const encode = (value: unknown): string =>
  btoa(utf8Encode(JSON.stringify(value)))
    .replace(/=/g, '')
    .replace(/\+/g, '-a')
    .replace(/\//g, '-b');

const decode = (code: string): unknown => {
  const base64 = code.replace(/-a/g, '+').replace(/-b/g, '/');
  return JSON.parse(utf8Decode(atob(base64.padEnd(Math.ceil(base64.length / 4) * 4, '='))));
};

function packPoints(source: readonly Point[]): string {
  const points = thin(source, 160);
  const scale = SIZE / (polylineLength(points) || 1);
  const origin = points[0]!;
  const lowest = Math.min(...points.map((p) => p[2]));
  const scaled = points.map((p): Point => [
    Math.round((p[0] - origin[0]) * scale),
    Math.round((p[1] - origin[1]) * scale),
    Math.round(p[2] - lowest),
  ]);
  const slim = simplify(scaled, 5);
  const hasHeight = slim.some((p) => p[2]);
  let previous: Point = [0, 0, 0];
  return slim
    .map((p) => {
      const step = [p[0] - previous[0], p[1] - previous[1]];
      if (hasHeight) step.push(p[2] - previous[2]);
      previous = p;
      return step.join(',');
    })
    .join(';');
}

function coordinate(value: number): number {
  if (!Number.isFinite(value) || Math.abs(value) > 1e5) throw new ShareCodeError('damaged');
  return value;
}

function unpackPoints(text: string): Point[] {
  const steps = text.split(';');
  if (steps.length < 2 || steps.length > MAX_LINK_POINTS) throw new ShareCodeError('damaged');
  let x = 0;
  let y = 0;
  let z = 0;
  const points = steps.map((step): Point => {
    const [dx = NaN, dy = NaN, dz = 0] = step.split(',').map(Number);
    x += dx;
    y += dy;
    z += dz;
    return [coordinate(x), coordinate(y), coordinate(z)];
  });
  if (polylineLength(points) < 1) throw new ShareCodeError('damaged');
  return points;
}

export function encodeTrack(track: SharedTrack): string {
  return encode({
    app: 'voidroll',
    format: FORMAT,
    id: track.id,
    name: track.name.slice(0, 40),
    from: track.from.slice(0, 16),
    author: track.author,
    version: track.version,
    created: track.created,
    updated: track.updated,
    scenery: track.scenery.map((b) => BIOME_NAMES[b]),
    music: track.tune === null ? undefined : TUNE_NAMES[track.tune],
    length: track.shape.length,
    points: packPoints(track.shape.points),
  });
}

const text = (value: unknown, limit: number): string =>
  typeof value === 'string' ? value.slice(0, limit) : '';
const identifier = (value: unknown): string => text(value, 100).replace(/\W/g, '').slice(0, 14);
const day = (value: unknown): string => {
  const date = text(value, 10);
  return /^20\d\d-[01]\d-[0-3]\d$/.test(date) ? date : '';
};

export function cleanScenery(value: unknown): Biome[] {
  const list = Array.isArray(value) ? value : [];
  const valid = list.filter(
    (b): b is Biome => Number.isInteger(b) && b >= 0 && b < BIOME_NAMES.length,
  );
  return [...new Set(valid)].slice(0, MAX_SCENERY);
}

/** Reads a code from a link. Nothing in it is trusted: every field is checked. */
export function decodeTrack(code: string): SharedTrack {
  let data: Record<string, unknown>;
  try {
    if (code.length > MAX_CODE_LENGTH) throw new Error('too long');
    data = decode(code) as Record<string, unknown>;
  } catch {
    throw new ShareCodeError('damaged');
  }
  if (data?.app !== 'voidroll' || typeof data.points !== 'string') {
    throw new ShareCodeError('damaged');
  }
  if (data.format !== FORMAT) throw new ShareCodeError('newer');
  if (typeof data.length !== 'number' || !Number.isFinite(data.length)) {
    throw new ShareCodeError('damaged');
  }
  const points = unpackPoints(data.points);
  const shape = { points, length: clamp(Math.round(data.length), 400, 3600) };
  if (!canBeRoad(shape)) throw new ShareCodeError('damaged');
  const scenery = Array.isArray(data.scenery) ? data.scenery : [];
  const tune = TUNE_NAMES.indexOf(data.music as (typeof TUNE_NAMES)[number]);
  return {
    id: identifier(data.id),
    author: identifier(data.author),
    name: text(data.name, 40),
    from: text(data.from, 16),
    version: typeof data.version === 'number' ? clamp(Math.trunc(data.version) || 1, 1, 999) : 1,
    created: day(data.created),
    updated: day(data.updated),
    scenery: cleanScenery(scenery.map((n) => BIOME_NAMES.indexOf(n as BiomeName))),
    tune: tune < 0 ? null : (tune as Tune),
    shape,
  };
}

const CODE = /[#?&]track[-=](eyJ[A-Za-z0-9-]+)/;

/** Finds a track code anywhere in the text, so a whole message can be pasted. */
export const findTrackCode = (message: string): string | null => CODE.exec(message)?.[1] ?? null;
