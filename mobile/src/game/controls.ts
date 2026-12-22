import { clamp } from '@void-roll/level-generator';
import type { TranslationKey } from '../i18n/translate';
import { useProfile } from '../state/profile';
import type { ScreenControls } from '../state/types';
import type { ControlName } from '../state/session';
import { useSession } from '../state/session';

/** What is pressed on the screen right now. */
class TouchInput {
  private readonly pressed = new Set<ControlName>();
  /** When a finger last touched the screen: a flick right after it is an accident. */
  lastTouch = 0;
  onJump: (() => void) | null = null;

  set(controls: ReadonlySet<ControlName>): void {
    const jumped = controls.has('jump') && !this.pressed.has('jump');
    this.pressed.clear();
    controls.forEach((c) => this.pressed.add(c));
    this.lastTouch = Date.now();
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

export const isTilting = (): boolean =>
  useProfile.getState().tilt && useSession.getState().tiltWorks;

/** Without tilt the screen must have something to steer with. */
export const visibleControls = (
  controls: ScreenControls,
  tilt: boolean,
  tiltWorks: boolean,
): ScreenControls => (controls === 'none' && !(tilt && tiltWorks) ? 'zones' : controls);

export const currentControls = (): ScreenControls =>
  visibleControls(useProfile.getState().controls, true, isTilting());

export type Move = 'steer' | 'speed' | 'wall';

const SCREEN_HINTS: Record<
  ScreenControls,
  Record<Move, readonly [alone: TranslationKey, besideTilt: TranslationKey] | null>
> = {
  zones: {
    steer: ['zone.steer', 'zone.orSteer'],
    speed: ['zone.speed', 'zone.orSpeed'],
    wall: ['zone.wall', 'zone.orWall'],
  },
  buttons: {
    steer: ['button.steer', 'button.orSteer'],
    speed: ['button.speed', 'button.orSpeed'],
    wall: ['button.wall', 'button.orWall'],
  },
  none: { steer: null, speed: null, wall: ['none.all', 'none.orWall'] },
};

export const CONTROLS_ABOUT: Record<ScreenControls, TranslationKey> = {
  zones: 'zone.all',
  buttons: 'button.all',
  none: 'none.all',
};

export const tiltHint = (move: Move, inverted: boolean): TranslationKey => {
  if (move === 'steer') return 'tilt.steer';
  if (move === 'wall') return 'tilt.wall';
  return inverted ? 'tilt.speedInverted' : 'tilt.speed';
};

/** How to make a move: the main way, and the other one if there is any. */
export function moveHints(move: Move): [TranslationKey, TranslationKey | null] {
  const hints = SCREEN_HINTS[currentControls()][move];
  if (isTilting()) {
    return [tiltHint(move, useProfile.getState().invertThrottle), hints?.[1] ?? null];
  }
  return [hints![0], null];
}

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

export interface ButtonPlace {
  name: ControlName;
  x: number;
  y: number;
}

/** The nearest button within reach. A sliding finger moves only between buttons of one side. */
export function pickButton(
  buttons: readonly ButtonPlace[],
  x: number,
  y: number,
  reach: number,
  current: ControlName | null | undefined,
): ControlName | null {
  let best: ControlName | null = null;
  let nearest = reach;
  for (const button of buttons) {
    if (current !== undefined && button.name === 'jump' && current !== 'jump') continue;
    const distance = Math.hypot(x - button.x, y - button.y);
    if (distance < nearest) {
      nearest = distance;
      best = button.name;
    }
  }
  return best;
}

export const joystickOffset = (value: number, radius: number): number =>
  clamp(value, -1, 1) * radius;
