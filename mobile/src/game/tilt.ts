import { clamp } from '@void-roll/level-generator';
import type { MotionEvent } from '@void-roll/game-native';

const DEGREES = 180 / Math.PI;
const STEER_DEAD_ZONE = 1.5;
const THROTTLE_DEAD_ZONE = 4;

/**
 * Turns the position of the phone into steering, throttle and jumps.
 * A flick up or a quick lift of the top edge jumps; the way back is ignored.
 */
export class TiltControl {
  steer = 0;
  throttle = 0;
  /** Sideways lean from the starting pose, radians. */
  lean = 0;
  /** Degrees of tilt for full steering. */
  range = 20;
  inverted = false;
  onFlick: (() => void) | null = null;

  private roll = 0;
  private pitch = 0;
  private rollCenter = 0;
  private pitchCenter = 0;
  private lastTime = 0;
  private lastFlick = -9;
  private lastReturn = -9;

  /** True once the sensor really sent something. */
  get active(): boolean {
    return this.lastTime > 0;
  }

  /** Uses the time of the sensor: after a hitch several events come at once. */
  update({ x, y, z, lift, time }: MotionEvent): void {
    this.roll = Math.asin(clamp(-x, -1, 1)) * DEGREES;
    const pitch = Math.atan2(y, z) * DEGREES;
    if (this.active && time > this.lastTime) {
      const change = wrapDegrees(pitch - this.pitch);
      if (Math.hypot(y, z) > 0.5) this.detectFlick(change / (time - this.lastTime) / 240, time);
    }
    this.pitch = pitch;
    this.lastTime = time;
    this.detectFlick(lift / 6, time);
    this.updateSteer();
    // A flick must not count as braking.
    if (time - this.lastFlick > 0.45) this.updateThrottle();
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
    const wanted = Math.sign(angle) * share * (this.inverted ? -1 : 1);
    this.throttle += (wanted - this.throttle) * 0.2;
  }

  private detectFlick(force: number, time: number): void {
    if (force < -0.6) {
      this.lastReturn = time;
    } else if (force > 1 && time - this.lastFlick > 0.6 && time - this.lastReturn > 0.3) {
      this.lastFlick = time;
      this.onFlick?.();
    }
  }
}

const wrapDegrees = (angle: number): number => angle - 360 * Math.round(angle / 360);
