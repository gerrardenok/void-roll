import type { SubmitScore } from '@void-roll/api-contract';
import { describe, expect, it } from 'vitest';
import { expiryOf, isDayOpen, isPlausible, openDays } from '../src/lib/rules';

const at = (time: string): number => Date.parse(time);

describe('daily board', () => {
  it('opens a day earlier for the east and stays open for late phones', () => {
    const day = '2026-05-10';
    expect(isDayOpen(day, at('2026-05-08T23:59:59Z'))).toBe(false);
    expect(isDayOpen(day, at('2026-05-09T00:00:00Z'))).toBe(true);
    expect(isDayOpen(day, at('2026-05-14T00:00:00Z'))).toBe(true);
    expect(isDayOpen(day, at('2026-05-14T00:00:01Z'))).toBe(false);
  });

  it('lists exactly the open days', () => {
    expect(openDays(at('2026-03-01T12:00:00Z'))).toEqual([
      '2026-02-26',
      '2026-02-27',
      '2026-02-28',
      '2026-03-01',
      '2026-03-02',
    ]);
    // At midnight one more day is still open.
    expect(openDays(at('2026-03-01T00:00:00Z'))).toHaveLength(6);
  });

  it('disappears two weeks later', () => {
    expect(expiryOf('2026-05-10')).toBe(at('2026-05-24T00:00:00Z') / 1000);
  });
});

it('stops only impossible speeds', () => {
  const run = (distance: number, time: number) => isPlausible({ distance, time } as SubmitScore);
  expect(run(450, 10)).toBe(true);
  expect(run(451, 10)).toBe(false);
});
