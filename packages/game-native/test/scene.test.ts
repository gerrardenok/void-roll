import { STEP, Simulation, Track } from '@void-roll/level-generator';
import { expect, it } from 'vitest';
import { SceneHeader, SceneWriter } from '../src/scene';
import type { SceneView } from '../src/scene';

const view: SceneView = {
  time: 0,
  deltaTime: 1 / 60,
  firstPerson: false,
  running: true,
  reducedMotion: false,
  lean: 0,
  freeShare: 1,
  closeUp: false,
  ballPattern: 0,
  darkSecondColor: false,
};

it('moves the world evenly when the steps of the physics do not fall evenly on the frames', () => {
  const sim = new Simulation(new Track({ mode: 'free', seed: 'even' }));
  const writer = new SceneWriter();
  const places: number[] = [];
  let rest = 0;
  for (let frame = 0; frame < 120; frame++) {
    // The clock is a little early in one frame and late in the next one.
    rest += 1 / 60 + (frame % 2 ? 0.0004 : -0.0004);
    while (rest >= STEP) {
      rest -= STEP;
      writer.remember(sim);
      sim.step(0, 0);
    }
    writer.writeGame(view, sim, rest / STEP);
    places.push(new Float64Array(writer.buffer)[SceneHeader.Distance]!);
  }
  const moves = places.slice(1).map((place, i) => place - places[i]!);
  const uneven = moves.slice(20).map((move, i) => Math.abs(move / moves[i + 19]! - 1));
  expect(Math.max(...uneven)).toBeLessThan(0.12);
});

it('shows a new run as it is, without the moment of the old one', () => {
  const options = { mode: 'free', seed: 'next' } as const;
  const old = new Simulation(new Track(options));
  const next = new Simulation(new Track(options));
  const writer = new SceneWriter();
  writer.remember(old);
  next.distance = 50;
  writer.writeGame(view, next, 0);
  expect(new Float64Array(writer.buffer)[SceneHeader.Distance]).toBe(50);
});
