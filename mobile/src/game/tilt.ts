import { clamp } from '@void-roll/level-generator';
import type { MotionEvent } from '@void-roll/game-native';

const DEGREES = 180 / Math.PI;
const STEER_DEAD_ZONE = 1.5;
const THROTTLE_DEAD_ZONE = 4;

/** Turns the position of the phone into steering and throttle. */
export class TiltControl {
  steer = 0;
  throttle = 0;
  /** Sideways lean from the starting pose, radians. */
  lean = 0;
  /** Degrees of tilt for full steering. */
  range = 20;

  private roll = 0;
  private pitch = 0;
  private rollCenter = 0;
  private pitchCenter = 0;
  private lastTime = 0;

  /** True once the sensor really sent something. */
  get active(): boolean {
    return this.lastTime > 0;
  }

  update({ x, y, z, time }: MotionEvent): void {
    this.roll = Math.asin(clamp(-x, -1, 1)) * DEGREES;
    this.pitch = Math.atan2(y, z) * DEGREES;
    this.lastTime = time;
    this.updateSteer();
    this.updateThrottle();
  }

  /** The current pose becomes the center. */
  center(): void {
    this.rollCenter = clamp(this.roll, -25, 25);
    this.pitchCenter = this.pitch;
    this.steer = this.throttle = this.lean = 0;
  }

  private updateSteer(): void {
    const angle = this.roll - this.rollCenter;
    this.lean = clamp(angle / DEGREES, -0.35, 0.35);
    const size = Math.max(0, Math.abs(angle) - STEER_DEAD_ZONE);
    const share = Math.min(1, size / (this.range - STEER_DEAD_ZONE)) ** 1.2;
    this.steer += (Math.sign(angle) * share - this.steer) * 0.45;
  }

  private updateThrottle(): void {
    const angle = wrapDegrees(this.pitchCenter - this.pitch);
    const size = Math.max(0, Math.abs(angle) - THROTTLE_DEAD_ZONE);
    const share = Math.min(1, size / (this.range * 0.9));
    this.throttle += (Math.sign(angle) * share - this.throttle) * 0.2;
  }
}

const wrapDegrees = (angle: number): number => angle - 360 * Math.round(angle / 360);
