import { describe, expect, it, vi } from 'vitest';
import { TiltControl } from '../src/game/tilt';

const RAD = Math.PI / 180;
/** A phone held at `pitch` and leaned by `roll`, both in degrees. */
const pose = (roll: number, pitch: number, time: number, lift = 0) => ({
  time,
  x: -Math.sin(roll * RAD),
  y: Math.sin(pitch * RAD) * Math.cos(roll * RAD),
  z: Math.cos(pitch * RAD) * Math.cos(roll * RAD),
  lift,
});

function hold(tilt: TiltControl, roll: number, pitch: number, from: number): void {
  for (let i = 0; i < 120; i++) tilt.update(pose(roll, pitch, from + i / 60));
}

function centered(): TiltControl {
  const tilt = new TiltControl();
  hold(tilt, 0, 40, 1);
  tilt.center();
  return tilt;
}

describe('TiltControl', () => {
  it('is active after the first event', () => {
    const tilt = new TiltControl();
    expect(tilt.active).toBe(false);
    tilt.update(pose(0, 0, 1));
    expect(tilt.active).toBe(true);
  });

  it('ignores a trembling hand', () => {
    const tilt = centered();
    hold(tilt, 1.4, 43, 4);
    expect(tilt.steer).toBeCloseTo(0);
    expect(tilt.throttle).toBeCloseTo(0);
  });

  it('steers fully at the chosen angle, to both sides', () => {
    const tilt = centered();
    tilt.range = 15;
    hold(tilt, 15, 40, 4);
    expect(tilt.steer).toBeCloseTo(1);
    hold(tilt, -30, 40, 7);
    expect(tilt.steer).toBeCloseTo(-1);
  });

  it('speeds up when tilted away, or towards the player when inverted', () => {
    const tilt = centered();
    hold(tilt, 0, 15, 4);
    expect(tilt.throttle).toBeCloseTo(1);
    tilt.inverted = true;
    hold(tilt, 0, 15, 7);
    expect(tilt.throttle).toBeCloseTo(-1);
  });

  it('knows that 179 and -179 degrees are neighbours', () => {
    const tilt = new TiltControl();
    hold(tilt, 0, 179, 1);
    tilt.center();
    hold(tilt, 0, -179, 4);
    expect(tilt.throttle).toBeCloseTo(0);
  });

  it('jumps once per lift and ignores the way back', () => {
    const tilt = centered();
    tilt.onFlick = vi.fn();
    tilt.update(pose(0, 40, 4, 8));
    tilt.update(pose(0, 40, 4.1, 8));
    expect(tilt.onFlick).toHaveBeenCalledTimes(1);
    tilt.update(pose(0, 40, 5, -8));
    tilt.update(pose(0, 40, 5.1, 8));
    expect(tilt.onFlick).toHaveBeenCalledTimes(1);
    tilt.update(pose(0, 40, 6, 8));
    expect(tilt.onFlick).toHaveBeenCalledTimes(2);
  });

  it('does not brake during a flick', () => {
    const tilt = centered();
    tilt.update(pose(0, 40, 4, 8));
    tilt.update(pose(0, 80, 4.1));
    expect(tilt.throttle).toBe(0);
  });
});
