import { averageSpeedKmh, climbAndDescent, LEVEL_COUNT, rateRun } from '@void-roll/level-generator';
import type { Simulation } from '@void-roll/level-generator';
import { useProfile, withDailyRecord } from '../state/profile';
import type { ProfileData } from '../state/profile';
import type { RunResult } from '../state/session';
import { trailOf } from './trail';
import type { RunSpec } from './spec';

/** The record a run is compared with, null when there is none. */
export function bestOf(spec: RunSpec, { records }: ProfileData): number | null {
  if (spec.kind === 'path') return records.paths[spec.recordId] ?? null;
  if (spec.kind === 'level') return records.level || null;
  if (spec.kind === 'tutorial') return null;
  return spec.freeKind === 'daily' ? (records.daily[spec.day] ?? null) : records.free;
}

function valueOf(spec: RunSpec, sim: Simulation): number {
  if (spec.kind === 'level') return spec.level.number;
  return spec.kind === 'path' ? Number(sim.time.toFixed(2)) : Math.floor(sim.distance);
}

/** `previousBest` is the record before the start: the run itself may be saved on its way. */
export function rate(
  spec: RunSpec,
  sim: Simulation,
  location: number,
  previousBest = bestOf(spec, useProfile.getState()),
): RunResult {
  const value = valueOf(spec, sim);
  const counts = spec.kind === 'free' ? value > 0 : sim.finished;
  const better =
    previousBest === null || (spec.kind === 'path' ? value < previousBest : value > previousBest);
  const { length, obstacles } = sim.track;
  return {
    spec,
    finished: sim.finished,
    crash: sim.crash,
    value,
    previousBest,
    isRecord: counts && better,
    stars: spec.kind === 'level' ? rateRun(spec.level, sim) : null,
    previousStars:
      spec.kind === 'level' ? (useProfile.getState().stars[spec.level.number] ?? 0) : 0,
    progress: Number.isFinite(length) ? Math.floor((sim.distance / length) * 100) : 0,
    averageSpeed: Math.round(averageSpeedKmh(sim)),
    topSpeed: Math.round(sim.topSpeed * 3.6),
    ...climbAndDescent(sim.track, Math.floor(sim.distance) + 1),
    obstacles: obstacles.filter((o) => o.z + o.length < sim.distance).length,
    locations: location + 1,
    distance: Math.floor(sim.distance),
    time: sim.time,
  };
}

/** Writes the result into the profile. Returns true when there is something for the server. */
export function saveResult(result: RunResult, sim: Simulation): boolean {
  const { spec, value, isRecord } = result;
  const { records, stars, lastRuns, unsent, update } = useProfile.getState();
  if (spec.kind === 'free') {
    const { freeKind, day } = spec;
    const daily = freeKind === 'daily';
    const { distance, time, locations } = result;
    const crash = result.crash ?? 'left';
    const last = { day, distance, time, locations, crash, at: Date.now(), trail: trailOf(sim) };
    // The leaderboard opens where this run counts.
    update({ lastRuns: { ...lastRuns, [freeKind]: last }, board: daily ? 'daily' : 'free' });
    if (!isRecord) return false;
    update({
      records: daily
        ? { ...records, daily: withDailyRecord(records.daily, day, value) }
        : { ...records, free: value },
      unsent: { ...unsent, [daily ? day : 'free']: { distance: value, time } },
    });
    return true;
  }
  if (spec.kind === 'path' && isRecord) {
    update({ records: { ...records, paths: { ...records.paths, [spec.recordId]: value } } });
  }
  if (spec.kind === 'level' && result.finished) {
    const { number } = spec.level;
    const earned = result.stars?.filter(Boolean).length ?? 0;
    update({
      records: { ...records, level: Math.max(records.level, number) },
      stars: { ...stars, [number]: Math.max(stars[number] ?? 0, earned) },
      level: Math.min(LEVEL_COUNT, number + 1),
    });
  }
  return false;
}
