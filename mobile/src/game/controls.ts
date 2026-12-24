import { clamp } from '@void-roll/level-generator';
import type { TranslationKey } from '../i18n/translate';
import type { ControlName } from '../state/session';
import { useSession } from '../state/session';

/** What is pressed on the screen right now. */
class TouchInput {
  private readonly pressed = new Set<ControlName>();
  onJump: (() => void) | null = null;

  set(controls: ReadonlySet<ControlName>): void {
    const jumped = controls.has('jump') && !this.pressed.has('jump');
    this.pressed.clear();
    controls.forEach((c) => this.pressed.add(c));
    if (jumped) this.onJump?.();
  }

  clear(): void {
    this.pressed.clear();
  }

  get steer(): number {
    return Number(this.pressed.has('right')) - Number(this.pressed.has('left'));
  }

  get throttle(): number {
    return Number(this.pressed.has('up')) - Number(this.pressed.has('down'));
  }
}
export const touchInput = new TouchInput();

/**
 * The phone steers and a touch anywhere jumps. Only a phone without the sensor
 * gets areas on the screen: something has to steer the ball.
 */
export const isTilting = (): boolean => useSession.getState().tiltWorks;

export type Move = 'steer' | 'speed' | 'walls' | 'wall' | 'edges' | 'spark';

/** How to make a move on this phone. */
export const moveHint = (move: Move): TranslationKey =>
  isTilting() ? `tilt.${move}` : `zone.${move}`;

/** Zones cover the whole screen. A finger that slides never starts a jump. */
export function pickZone(x: number, y: number, current: ControlName | null): ControlName {
  if (current === 'jump') return 'jump';
  if (current === 'left' || current === 'right') return x < 0.5 ? 'left' : 'right';
  if (current) return y < 0.5 ? 'up' : 'down';
  if (y < 0.4) return 'up';
  if (y > 0.84) return 'down';
  if (x < 0.32) return 'left';
  return x > 0.68 ? 'right' : 'jump';
}

export const joystickOffset = (value: number, radius: number): number =>
  clamp(value, -1, 1) * radius;
