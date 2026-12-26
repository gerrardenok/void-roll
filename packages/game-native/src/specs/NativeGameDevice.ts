import { TurboModuleRegistry } from 'react-native';
import type { CodegenTypes, TurboModule } from 'react-native';

export interface MotionEvent {
  /** Direction to the sky on the axes of the phone: right, top edge, out of the screen. */
  x: number;
  y: number;
  z: number;
  /** Acceleration of the phone towards the sky without gravity, m/s². */
  lift: number;
  /** When it was measured, seconds. Only the difference of two events has a meaning. */
  time: number;
}

export interface Spec extends TurboModule {
  isMotionAvailable(): boolean;
  startMotion(): void;
  stopMotion(): void;
  readonly onMotion: CodegenTypes.EventEmitter<MotionEvent>;
  /** 0 is a light tick, 1 a clear tap, 2 a hit. */
  haptic(strength: number): void;
  setKeepAwake(enabled: boolean): void;
  /** Closes the app. On iOS the process ends at once, so everything must be saved before. */
  exitApp(): void;
  /** Game Center on iOS, Play Games on Android when the build has its id. */
  isGameAccountAvailable(): boolean;
  /** Resolves with the nickname of the account. */
  signInToGameAccount(): Promise<string>;
  /** A random id from the secure source of the system. */
  createUuid(): string;
}

export default TurboModuleRegistry.getEnforcing<Spec>('VoidRollGameDevice');
