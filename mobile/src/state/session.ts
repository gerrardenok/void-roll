import type { CrashReason } from '@void-roll/level-generator';
import { create } from 'zustand';
import type { Achievement } from '../game/achievement';
import { isHoliday } from '../game/holiday';
import type { RunSpec } from '../game/spec';
import type { GameMode } from './types';

export type Screen =
  | 'language'
  | 'home'
  | 'mode'
  | 'customize'
  | 'board'
  | 'settings'
  | 'about'
  | 'who'
  | 'unlock'
  | 'ready';
/**
 * boot: loading; menu: a screen over the demo; run, pause, over: the game;
 * achievement: congratulations, if there is a reason; results: the end of the run;
 * greeting: the New Year letter.
 */
export type Phase =
  'boot' | 'menu' | 'greeting' | 'run' | 'pause' | 'over' | 'achievement' | 'results';
export type WantMore = 'something' | 'levels' | 'patterns' | 'sounds';

export interface Countdown {
  /** null while the location is announced. */
  number: number | null;
  title: string;
  text: string;
}

export interface Hud {
  score: string;
  details: string;
}

export interface TutorialView {
  step: number;
  text: string;
  done: boolean;
  /** Controls to light up. */
  highlight: readonly ControlName[];
}
export type ControlName = 'up' | 'down' | 'left' | 'right' | 'jump';

export interface RunResult {
  spec: RunSpec;
  finished: boolean;
  crash: CrashReason | null;
  /** Metres, seconds or the level, depending on the run. */
  value: number;
  previousBest: number | null;
  isRecord: boolean;
  stars: [boolean, boolean, boolean] | null;
  /** Stars of the level before this run. */
  previousStars: number;
  /** Percent of the road, for roads that end. */
  progress: number;
  averageSpeed: number;
  topSpeed: number;
  climb: number;
  descent: number;
  obstacles: number;
  locations: number;
  distance: number;
  time: number;
}

export interface Session {
  phase: Phase;
  screen: Screen;
  /** Where Back leads from the About screen. */
  returnTo: Screen;
  wantMore: WantMore;
  mode: GameMode;
  loading: { progress: number; text: string; ready: boolean };
  countdown: Countdown | null;
  hud: Hud;
  tutorial: TutorialView | null;
  toast: { text: string; id: number } | null;
  result: RunResult | null;
  achievement: Achievement | null;
  /** The next level after the finished one. */
  upcomingLevel: number;
  /** Number of the location that was just finished, 0 when none. */
  finishedWorld: number;
  /** The run on the screen; its page shows the same track. */
  spec: RunSpec | null;
  /** Changes whenever the track behind the page is replaced. */
  trackId: number;
  /** The name given to a new path before it is drawn. */
  newPathName: string;
  /** Somebody else owns the nickname, so another one is needed. */
  nicknameLost: boolean;
  /** Tilting really works on this phone. */
  tiltWorks: boolean;
  /** Share of the screen left free by the menu. */
  freeShare: number;
  /** Today is one of the New Year holidays. */
  holiday: boolean;
}

export const useSession = create<Session>()(() => ({
  phase: 'boot',
  screen: 'home',
  returnTo: 'home',
  wantMore: 'something',
  mode: 'free',
  loading: { progress: 0, text: '', ready: false },
  countdown: null,
  hud: { score: '', details: '' },
  tutorial: null,
  toast: null,
  result: null,
  achievement: null,
  upcomingLevel: 0,
  finishedWorld: 0,
  spec: null,
  trackId: 0,
  newPathName: '',
  nicknameLost: false,
  tiltWorks: false,
  freeShare: 1,
  holiday: isHoliday(new Date()),
}));

export const setSession = useSession.setState;

let toastId = 0;
export function showToast(text: string | null): void {
  if (text) setSession({ toast: { text, id: ++toastId } });
}
