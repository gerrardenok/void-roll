import { expect, it } from 'vitest';
import { isHoliday } from '../src/game/holiday';

it.each([
  [new Date(2026, 11, 23, 23, 59), false],
  [new Date(2026, 11, 24, 0, 0), true],
  [new Date(2026, 11, 31, 23, 59), true],
  [new Date(2027, 0, 1, 0, 0), true],
  [new Date(2027, 0, 7, 23, 59), true],
  [new Date(2027, 0, 8, 0, 0), false],
  [new Date(2027, 6, 1), false],
  [new Date(2027, 11, 24), true],
])('the holidays last from December 24 to January 7 of every year: %s', (date, expected) => {
  expect(isHoliday(date)).toBe(expected);
});
