import type { SubmitScore } from '@void-roll/api-contract';

const DAY_MS = 86_400_000;
/** Metres per second. The fastest descent of the game stays below it. */
const MAX_SPEED = 45;
/** A phone may be offline for a while, and its day may start earlier than ours. */
const MAX_DAYS_LATE = 3;
const MAX_DAYS_EARLY = 1;
const DAILY_LIFETIME_DAYS = 14;

const startOf = (day: string): number => Date.parse(`${day}T00:00:00Z`);

/** Stops only what cannot happen in the game at all: the server does not replay runs. */
export const isPlausible = ({ distance, time }: SubmitScore): boolean =>
  distance / time <= MAX_SPEED;

export function isDayOpen(day: string, now: number): boolean {
  const age = (now - startOf(day)) / DAY_MS;
  return age >= -MAX_DAYS_EARLY && age <= MAX_DAYS_LATE + 1;
}

/** All days that take runs now. */
export function openDays(now: number): string[] {
  const days: string[] = [];
  for (let shift = -MAX_DAYS_LATE - 1; shift <= MAX_DAYS_EARLY; shift++) {
    const day = new Date(now + shift * DAY_MS).toISOString().slice(0, 10);
    if (isDayOpen(day, now)) days.push(day);
  }
  return days;
}

/** Seconds, as DynamoDB wants. Daily boards disappear by themselves. */
export const expiryOf = (day: string): number =>
  Math.floor((startOf(day) + DAILY_LIFETIME_DAYS * DAY_MS) / 1000);
