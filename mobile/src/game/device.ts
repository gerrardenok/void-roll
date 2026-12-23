import { gameDevice } from '@void-roll/game-native';
import { setSession } from '../state/session';
import { useProfile } from '../state/profile';
import { now } from '../utils/clock';
import { TiltControl } from './tilt';

/** A phone that has the sensor but stays silent is treated as one without it. */
const FIRST_EVENT_TIMEOUT_MS = 1200;

export const Haptic = { Tick: 0, Tap: 1, Hit: 2 } as const;
export const haptic = (strength: (typeof Haptic)[keyof typeof Haptic]): void =>
  gameDevice.haptic(strength);
export const keepAwake = (enabled: boolean): void => gameDevice.setKeepAwake(enabled);

export const tilt = new TiltControl();
let subscription: { remove: () => void } | null = null;
/** Ends the wait for the first event of the sensor. */
let endWait: ((works: boolean) => void) | null = null;

/** Until a run proves otherwise a phone with the sensor can be tilted. */
export const detectTilt = (): void => setSession({ tiltWorks: gameDevice.isMotionAvailable() });

export function applyTiltSettings(): void {
  const { sensitivity, invertThrottle } = useProfile.getState();
  tilt.range = sensitivity;
  tilt.inverted = invertThrottle;
}

/** Turns the sensor on for a run. Resolves with false when tilting is not possible. */
export async function startTilt(): Promise<boolean> {
  if (!useProfile.getState().tilt) return false;
  applyTiltSettings();
  if (!gameDevice.isMotionAvailable()) {
    setSession({ tiltWorks: false });
    return false;
  }
  if (!subscription) {
    subscription = gameDevice.onMotion((event) => {
      tilt.update(event, now());
      endWait?.(true);
    });
    gameDevice.startMotion();
  }
  const works = tilt.active || (await waitForMotion());
  // The player left meanwhile, that says nothing about the sensor.
  if (!subscription) return false;
  setSession({ tiltWorks: works });
  if (!works) stopTilt();
  return works;
}

export function stopTilt(): void {
  if (!subscription) return;
  gameDevice.stopMotion();
  subscription.remove();
  subscription = null;
  endWait?.(false);
}

function waitForMotion(): Promise<boolean> {
  return new Promise((resolve) => {
    const finish = (works: boolean): void => {
      endWait = null;
      clearTimeout(timer);
      resolve(works);
    };
    const timer = setTimeout(() => finish(false), FIRST_EVENT_TIMEOUT_MS);
    endWait = finish;
  });
}
