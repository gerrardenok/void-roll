import { beforeEach, describe, expect, it } from 'vitest';
import { Biome, createObstacle, ObstacleType, Simulation, STEP, Track } from '../src';
import type { ObstacleType as Type } from '../src';

let sim: Simulation;
const put = (type: Type, z: number, length = 1.25): void => {
  sim.track.obstacles.push(createObstacle({ type, left: -4, right: 4, z, length }));
};
const run = (seconds: number, steer = 0, throttle = 0): void => {
  for (let t = 0; t < seconds && !sim.over; t += STEP) sim.step(steer, throttle);
};
const runTo = (z: number): void => {
  while (sim.distance < z && !sim.over) sim.step(0);
};

beforeEach(() => {
  sim = new Simulation(new Track({ mode: 'tutorial', seed: 'sim', speed: 9, biome: Biome.Canyon }));
});

describe('ball', () => {
  it('speeds up and slows down with the throttle', () => {
    run(4, 0, 1);
    const fast = sim.speed;
    run(4, 0, -1);
    expect(sim.speed).toBeLessThan(fast);
  });

  it('is held by a rail and counts one touch', () => {
    run(3, 1);
    expect(sim.crash).toBeNull();
    expect(sim.railTouches).toBe(1);
    expect(sim.flow).toBe(0);
  });

  it('falls off where there is no rail', () => {
    sim.track.rails.fill(0);
    run(4, 1);
    expect(sim.crash).toBe('edge');
    expect(sim.falling).toBe(true);
    const { height } = sim;
    sim.step(0);
    expect(sim.height).toBeLessThan(height);
  });

  it('jumps for about a second', () => {
    sim.jump();
    sim.step(0);
    expect(sim.airborne).toBe(true);
    run(1.1);
    expect(sim.airborne).toBe(false);
    expect(sim.height).toBe(0);
  });

  it.each([
    [ObstacleType.Wall, 'wall'],
    [ObstacleType.Boulder, 'boulder'],
    [ObstacleType.Pit, 'pit'],
  ] as const)('crashes into obstacle %i and can jump over it', (type, reason) => {
    put(type, 30, type === ObstacleType.Pit ? 3 : 1.25);
    runTo(45);
    expect(sim.crash).toBe(reason);
    sim.recover(9);
    sim.distance = 0;
    sim.resetObstacles();
    runTo(27);
    sim.jump();
    runTo(45);
    expect(sim.crash).toBeNull();
  });

  it('hits a beam only in the air', () => {
    put(ObstacleType.Beam, 30, 0.5);
    runTo(29);
    expect(sim.crash).toBeNull();
    runTo(40);
    expect(sim.crash).toBeNull();
    put(ObstacleType.Beam, 60, 0.5);
    runTo(57);
    sim.jump();
    runTo(70);
    expect(sim.crash).toBe('beam');
  });

  it('collects sparks and reports gates', () => {
    const events: string[] = [];
    sim.events = { onSpark: () => events.push('spark'), onGate: (g) => events.push(g.kind) };
    sim.track.sparks.push({ z: 20, x: 0, taken: false });
    sim.track.gates.push({ z: 30, kind: 'half' }, { z: 40, kind: 'finish' });
    runTo(50);
    expect(events).toEqual(['spark', 'half', 'finish']);
    expect(sim.sparksTaken).toBe(1);
    expect(sim.finished).toBe(true);
  });
});
