import type { RunResult } from '../state/session';

/** What a run is congratulated for. */
export type Achievement =
  | { kind: 'distance'; daily: boolean; day: string; metres: number; previous: number | null }
  | { kind: 'level'; number: number; stars: number; moreStars: number; first: boolean }
  | { kind: 'path'; seconds: number; previous: number | null };

/** Returns null for an ordinary run: congratulations for everything would be worth nothing. */
export function achievementOf(result: RunResult): Achievement | null {
  const { spec, value, previousBest, isRecord, stars, previousStars, finished } = result;
  if (spec.kind === 'free' && isRecord) {
    const daily = spec.freeKind === 'daily';
    return { kind: 'distance', daily, day: spec.day, metres: value, previous: previousBest };
  }
  if (spec.kind === 'path' && isRecord) {
    return { kind: 'path', seconds: value, previous: previousBest };
  }
  if (spec.kind === 'level' && finished) {
    const earned = stars?.filter(Boolean).length ?? 0;
    const moreStars = Math.max(0, earned - previousStars);
    if (!isRecord && !moreStars) return null;
    return { kind: 'level', number: value, stars: earned, moreStars, first: isRecord };
  }
  return null;
}
