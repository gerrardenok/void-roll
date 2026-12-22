import { describe, expect, it } from 'vitest';
import {
  Biome,
  decodeTrack,
  encodeTrack,
  findTrackCode,
  shapeFromDrawing,
  shapeId,
  ShareCodeError,
} from '../src';
import type { ScreenPoint, SharedTrack } from '../src';

const line = Array.from({ length: 400 }, (_, i): ScreenPoint => [
  i * 0.8,
  70 + 50 * Math.sin(i / 40),
]);
const shape = shapeFromDrawing(line, 340)!;
const track: SharedTrack = {
  id: 'abc123',
  author: 'me12345',
  name: 'Шлях مسار ✨',
  from: 'Мікола',
  version: 3,
  created: '2026-01-02',
  updated: '2026-02-03',
  scenery: [Biome.City, Biome.Void],
  tune: 2,
  shape,
};
const rawCode = (data: object): string =>
  btoa(JSON.stringify({ app: 'voidroll', format: 1, length: 900, points: '0,0;9,9', ...data }));
const errorOf = (code: string): string => {
  try {
    decodeTrack(code);
  } catch (e) {
    if (e instanceof ShareCodeError) return e.code;
  }
  return 'none';
};

describe('drawing', () => {
  it('ignores an accidental touch and limits the number of points', () => {
    expect(
      shapeFromDrawing(
        [
          [0, 0],
          [10, 10],
        ],
        300,
      ),
    ).toBeNull();
    expect(shape.points.length).toBeLessThanOrEqual(300);
  });
});

describe('share code', () => {
  it('carries the whole track', () => {
    const code = encodeTrack(track);
    const { shape: received, ...rest } = decodeTrack(code);
    const { shape: sent, ...expected } = track;
    expect(rest).toEqual(expected);
    expect(received).toHaveLength(sent.length);
    expect(code).toMatch(/^eyJ[A-Za-z0-9-]+$/);
    expect(code.length).toBeLessThan(1500);
  });

  it('gives the same id for the same shape', () => {
    const a = decodeTrack(encodeTrack(track)).shape.points;
    const b = decodeTrack(encodeTrack({ ...track, name: 'Other' })).shape.points;
    expect(shapeId(a)).toBe(shapeId(b));
  });

  it('is found inside a message', () => {
    const code = encodeTrack(track);
    expect(findTrackCode(`Look: voidroll://open?track=${code} nice`)).toBe(code);
    expect(findTrackCode('https://example.com')).toBeNull();
  });

  it('rejects damaged, foreign and newer codes', () => {
    expect(errorOf(encodeTrack(track).slice(0, -40))).toBe('damaged');
    expect(errorOf('eyJ')).toBe('damaged');
    expect(errorOf(rawCode({ app: 'other' }))).toBe('damaged');
    expect(errorOf(rawCode({ points: '1,2;x,3' }))).toBe('damaged');
    expect(errorOf(rawCode({ points: '0,0;0,0' }))).toBe('damaged');
    expect(errorOf(rawCode({ format: 2 }))).toBe('newer');
  });

  it('cleans fields it does not trust', () => {
    const result = decodeTrack(
      rawCode({
        name: 'x'.repeat(99),
        scenery: ['Nope', 'City'],
        music: 7,
        version: -5,
        id: '<b>',
      }),
    );
    expect(result).toMatchObject({
      name: 'x'.repeat(40),
      scenery: [Biome.City],
      tune: null,
      version: 1,
      id: 'b',
    });
  });
});
