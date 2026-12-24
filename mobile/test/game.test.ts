import { generateLevel, Simulation, Track } from '@void-roll/level-generator';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { achievementOf } from '../src/game/achievement';
import { joystickOffset, moveHint, pickZone, touchInput } from '../src/game/controls';
import { hudText } from '../src/game/hud';
import { rivalGates } from '../src/game/rivals';
import { bestOf, rate, saveResult } from '../src/game/runResult';
import {
  buildSpec,
  crashKey,
  freeSpec,
  isOutdated,
  levelNote,
  levelPlace,
  taskTexts,
  tutorialSpec,
} from '../src/game/spec';
import type { RunSpec } from '../src/game/spec';
import { trailOf } from '../src/game/trail';
import { LESSON_MOVES, Tutorial, TUTORIAL_STEPS } from '../src/game/tutorial';
import { getTranslator } from '../src/i18n/translate';
import { useProfile } from '../src/state/profile';
import { setSession, useSession } from '../src/state/session';
import { isoDay } from '../src/utils/format';

const profile = () => useProfile.getState();
const english = getTranslator('en');

/** A run that ended at the given place. */
function runOf(spec: RunSpec, changes: Partial<Simulation>): Simulation {
  const sim = new Simulation(new Track(spec.track));
  sim.track.ensure(1000);
  return Object.assign(sim, changes);
}
const pathSpec: RunSpec = {
  kind: 'path',
  recordId: 'p1',
  name: 'Path',
  track: { mode: 'free', seed: 'x' },
  tune: null,
};
const level = generateLevel(3, () => 'seed');
const levelSpec: RunSpec = { kind: 'level', level, track: level.track, tune: null };
const finish = (spec: RunSpec, changes: Partial<Simulation>) => {
  const sim = runOf(spec, changes);
  const result = rate(spec, sim, 0);
  return { result, forServer: saveResult(result, sim) };
};

describe('results', () => {
  it('counts a free run by metres', () => {
    const spec = freeSpec('random');
    const { result, forServer } = finish(spec, { distance: 120.7, time: 20, crash: 'wall' });
    expect(result).toMatchObject({ value: 120, isRecord: true, previousBest: null });
    expect(forServer).toBe(true);
    expect(profile().records.free).toBe(120);
    expect(profile().unsent).toEqual({ free: { distance: 120, time: 20 } });
    expect(profile().lastRuns.random).toMatchObject({ distance: 120, crash: 'wall' });
    expect(finish(spec, { distance: 100, time: 20, crash: 'pit' }).forServer).toBe(false);
    expect(profile().records.free).toBe(120);
  });

  it('keeps the track of the day apart', () => {
    finish(freeSpec('daily'), { distance: 50, time: 9 });
    expect(profile().records).toMatchObject({ free: null, daily: { [isoDay()]: 50 } });
    expect(Object.keys(profile().unsent)).toEqual([isoDay()]);
  });

  it('has no record for standing still', () => {
    expect(finish(freeSpec('random'), { distance: 0.4 }).result.isRecord).toBe(false);
  });

  it('counts a path by time, the shorter the better', () => {
    expect(finish(pathSpec, { finished: true, time: 30 }).result.isRecord).toBe(true);
    expect(finish(pathSpec, { finished: true, time: 31 }).result.isRecord).toBe(false);
    expect(finish(pathSpec, { finished: false, time: 5 }).result.isRecord).toBe(false);
    finish(pathSpec, { finished: true, time: 29.004 });
    expect(bestOf(pathSpec, profile())).toBe(29);
  });

  it('opens the next level and never takes stars away', () => {
    profile().update({ stars: { 3: 3 } });
    const { result } = finish(levelSpec, { finished: true, time: 60 });
    expect(result.stars?.[0]).toBe(true);
    expect(profile()).toMatchObject({ level: 4, stars: { 3: 3 }, records: { level: 3 } });
    expect(finish(levelSpec, { crash: 'edge' }).result).toMatchObject({ finished: false });
  });

  it('compares a run with the record before its start', () => {
    const spec = freeSpec('random');
    finish(spec, { distance: 100, time: 20, crash: 'pit' });
    // The same run, saved once on its way.
    const early = runOf(spec, { distance: 150, time: 25 });
    saveResult(rate(spec, early, 0, 100), early);
    expect(profile().lastRuns.random).toMatchObject({ distance: 150, crash: 'left' });
    const late = runOf(spec, { distance: 170, time: 28, crash: 'wall' });
    const result = rate(spec, late, 0, 100);
    expect(result).toMatchObject({ isRecord: true, previousBest: 100 });
    saveResult(result, late);
    expect(profile().records.free).toBe(170);
  });

  it('opens the leaderboard where the last run counts', () => {
    finish(freeSpec('daily'), { distance: 50, time: 9 });
    expect(profile().board).toBe('daily');
    finish(freeSpec('random'), { distance: 50, time: 9 });
    expect(profile().board).toBe('free');
  });

  it('draws the trail of any run', () => {
    expect(trailOf(runOf(pathSpec, { distance: 0 }))).toHaveLength(2);
    expect(trailOf(runOf(pathSpec, { distance: 900 })).length).toBeLessThanOrEqual(141);
  });
});

describe('achievements', () => {
  const of = (spec: RunSpec, changes: Partial<Simulation>) =>
    achievementOf(finish(spec, changes).result);

  it('are records of a free run', () => {
    const spec = freeSpec('random');
    expect(of(spec, { distance: 100 })).toMatchObject({ metres: 100, previous: null });
    expect(of(spec, { distance: 90 })).toBeNull();
    expect(of(spec, { distance: 130 })).toMatchObject({ metres: 130, previous: 100, daily: false });
    expect(of(freeSpec('daily'), { distance: 10 })).toMatchObject({ daily: true, day: isoDay() });
  });

  it('are better times of a path', () => {
    expect(of(pathSpec, { finished: true, time: 30 })).toMatchObject({ previous: null });
    expect(of(pathSpec, { finished: true, time: 28 })).toMatchObject({ seconds: 28, previous: 30 });
    expect(of(pathSpec, { finished: true, time: 29 })).toBeNull();
    expect(of(pathSpec, { crash: 'wall', time: 1 })).toBeNull();
  });

  it('are new levels and new stars', () => {
    const first = of(levelSpec, { finished: true, time: 60 });
    expect(first).toMatchObject({ kind: 'level', number: 3, first: true });
    expect(of(levelSpec, { finished: true, time: 60 })).toBeNull();
    profile().update({ stars: { 3: 0 } });
    expect(of(levelSpec, { finished: true, time: 60 })).toMatchObject({ first: false });
    expect(of(levelSpec, { crash: 'pit' })).toBeNull();
  });
});

describe('texts of a run', () => {
  const lines = (spec: RunSpec, changes: Partial<Simulation>) =>
    hudText(spec, runOf(spec, changes), english);

  it('shows what matters in each mode', () => {
    expect(lines(freeSpec('random'), { distance: 12.9 }).score).toContain('12');
    expect(lines(pathSpec, { time: 65 }).score).toBe('1:05.00');
    expect(lines(levelSpec, { distance: 1e6 }).score).toBe('100%');
    expect(lines(tutorialSpec(), {}).score).toBe('');
  });

  it('describes levels', () => {
    for (let number = 1; number <= 50; number++) {
      expect(levelNote(number, english)).not.toBe('');
      expect(levelPlace(number, english)).toMatch(/\d/);
    }
    expect(taskTexts(level, english)).toHaveLength(3);
    expect(english.t(crashKey('beam'))).not.toBe('');
  });
});

describe('specs', () => {
  it('follows the choices of the menu', () => {
    expect(buildSpec('free')).toMatchObject({ kind: 'free', freeKind: 'random' });
    profile().update({ level: 9 });
    expect(buildSpec('level')).toMatchObject({ kind: 'level', level: { number: 1 } });
    expect(buildSpec('path')).toBeNull();
  });

  it('notices midnight', () => {
    vi.useFakeTimers({ now: new Date(2026, 0, 1, 23, 59) });
    const spec = freeSpec('daily');
    expect(isOutdated(spec)).toBe(false);
    vi.setSystemTime(new Date(2026, 0, 2, 0, 1));
    expect(isOutdated(spec)).toBe(true);
    expect(isOutdated(pathSpec)).toBe(false);
    expect(isOutdated(null)).toBe(false);
  });
});

describe('rivals', () => {
  it('stand apart from each other and from the start', () => {
    const rivals = [500, 495, 30, 200].map((distance) => ({ distance, nickname: `P${distance}` }));
    expect(rivalGates(rivals, 300).map((g) => [g.z, g.kind])).toEqual([
      [200, 'rival'],
      [300, 'personalBest'],
      [495, 'rival'],
    ]);
  });

  it('are the best ones when there are too many', () => {
    const rivals = Array.from({ length: 90 }, (_, i) => ({ distance: i * 100, nickname: 'P' }));
    const gates = rivalGates(rivals, null);
    expect(gates).toHaveLength(40);
    expect(gates.at(-1)?.z).toBe(8900);
  });
});

describe('touch controls', () => {
  it.each([
    [0.5, 0.1, null, 'up'],
    [0.5, 0.9, null, 'down'],
    [0.1, 0.6, null, 'left'],
    [0.9, 0.6, null, 'right'],
    [0.5, 0.6, null, 'jump'],
    [0.5, 0.6, 'left', 'right'],
    [0.5, 0.6, 'up', 'down'],
    [0.1, 0.1, 'jump', 'jump'],
  ] as const)('at %d, %d after %s means %s', (x, y, current, zone) => {
    expect(pickZone(x, y, current)).toBe(zone);
  });

  it('keeps the dot inside of the circle', () => {
    expect(joystickOffset(3, 20)).toBe(20);
  });

  it('jumps once per touch', () => {
    touchInput.onJump = vi.fn();
    touchInput.set(new Set(['jump']));
    touchInput.set(new Set(['jump', 'left', 'up']));
    expect(touchInput.onJump).toHaveBeenCalledTimes(1);
    expect([touchInput.steer, touchInput.throttle]).toEqual([-1, 1]);
    touchInput.clear();
    expect(touchInput.steer).toBe(0);
  });

  it('teaches to tap while the phone steers, and areas without the sensor', () => {
    expect(moveHint('steer')).toBe('zone.steer');
    setSession({ tiltWorks: true });
    expect(moveHint('steer')).toBe('tilt.steer');
    expect(moveHint('wall')).toBe('tilt.wall');
  });
});

describe('Tutorial', () => {
  const onNewRoad = vi.fn();
  let sim: Simulation;
  let tutorial: Tutorial;
  const view = () => useSession.getState().tutorial!;
  /** Steers left and right, the first lesson. */
  function passFirst(): void {
    sim.x = -2;
    tutorial.update();
    sim.x = 2;
    expect(tutorial.update()).toBe('stepDone');
  }

  beforeEach(() => {
    sim = runOf(tutorialSpec(), {});
    tutorial = new Tutorial(sim, onNewRoad);
    tutorial.restart();
  });

  it('praises, then goes on to the next lesson', () => {
    passFirst();
    expect(view().done).toBe(true);
    for (let i = 0; i < 125; i++) tutorial.update();
    expect(tutorial.step).toBe(1);
    expect(view()).toMatchObject({ step: 1, done: false });
  });

  it('does not repeat a finished lesson after a pause or a crash', () => {
    passFirst();
    tutorial.restart();
    sim.crash = 'wall';
    tutorial.restart();
    expect(sim.over).toBe(false);
    expect(view().done).toBe(true);
    for (let i = 0; i < 125; i++) tutorial.update();
    expect(tutorial.step).toBe(1);
  });

  it('explains every lesson for the tilt or for the touches', () => {
    const texts = (tiltWorks: boolean): string[] => {
      setSession({ tiltWorks });
      return LESSON_MOVES.map((move) => getTranslator().t(moveHint(move)));
    };
    const tilting = texts(true);
    const touching = texts(false);
    expect(LESSON_MOVES).toHaveLength(TUTORIAL_STEPS);
    tilting.forEach((text, i) => expect(text).not.toBe(touching[i]));
  });

  it('puts the ball back on the road after a crash', () => {
    sim.crash = 'edge';
    onNewRoad.mockClear();
    tutorial.restart();
    expect(sim.over).toBe(false);
    expect(onNewRoad).toHaveBeenCalled();
    expect(tutorial.step).toBe(0);
  });

  it('can be finished', () => {
    let outcome = '';
    for (let i = 0; i < 60_000 && outcome !== 'finished'; i++) {
      // The road is simply passed: the lessons only look at the ball.
      sim.distance += tutorial.step > 1 ? 0.1 : 0;
      sim.x = i % 200 < 100 ? -2 : 2;
      sim.throttle = i % 400 < 200 ? 1 : -1;
      if (tutorial.step === TUTORIAL_STEPS - 1 && i % 2000 > 1000) sim.sparksTaken = 1;
      outcome = tutorial.update();
    }
    expect(outcome).toBe('finished');
  });
});
