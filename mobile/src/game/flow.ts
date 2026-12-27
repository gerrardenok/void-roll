import { LEVEL_COUNT } from '@void-roll/level-generator';
import { gameDevice } from '@void-roll/game-native';
import { AccessibilityInfo, AppState, BackHandler, Linking, Platform } from 'react-native';
import { sound } from '../audio/director';
import { getTranslator } from '../i18n/translate';
import { syncLeaderboard, whenNicknameLost } from '../state/leaderboard';
import { receiveLink } from '../state/paths';
import { isSignedIn, nextLevel, profileReady, useProfile } from '../state/profile';
import { setSession, showToast, useSession } from '../state/session';
import { savesFinished } from '../state/storage';
import type { AccountProvider, GameMode } from '../state/types';
import { loadTypeface } from '../theme/fonts';
import { wait } from '../utils/clock';
import { detectTilt } from './device';
import { game } from './engine';
import { prepareLevel } from './spec';

/** How the player gets from one part of the app to another. */

let pendingLink: string | null = null;

/** A link that came while the player was busy waits here. */
function openPendingLink(): boolean {
  if (!pendingLink) return false;
  const message = receiveLink(pendingLink);
  pendingLink = null;
  setSession({ mode: 'path' });
  game.open('mode');
  showToast(message);
  return true;
}

function handleLink(url: string | null | undefined): void {
  if (!url?.includes('track=')) return;
  pendingLink = url;
  const { phase, screen, spec } = useSession.getState();
  const learning = phase !== 'menu' && spec?.kind === 'tutorial';
  const entering = screen === 'who' || screen === 'language';
  if (phase !== 'boot' && !learning && !entering) openPendingLink();
}

const enterGame = (): void => {
  if (!openPendingLink()) game.open('home');
};

/** The tap on the start screen. */
export function enter(): void {
  sound.play('start');
  if (useProfile.getState().languageChosen) signInOrPlay();
  else game.open('language');
}

/** The first start goes on after the language is chosen. */
export function confirmLanguage(): void {
  useProfile.getState().update({ languageChosen: true });
  signInOrPlay();
}

function signInOrPlay(): void {
  const profile = useProfile.getState();
  if (!isSignedIn(profile) || useSession.getState().nicknameLost) game.open('who');
  else if (!profile.tutorialDone) void game.startTutorial();
  else enterGame();
}

export function signInAs(nickname: string, account: AccountProvider | null): void {
  const { nickname: before, nicknameConfirmed, tutorialDone, update } = useProfile.getState();
  update({ nickname, account, nicknameConfirmed: nicknameConfirmed && before === nickname });
  setSession({ nicknameLost: false });
  void syncLeaderboard();
  if (tutorialDone) enterGame();
  else void game.startTutorial();
}

export function signOut(): void {
  useProfile.getState().update({ nickname: '', account: null, nicknameConfirmed: false });
  game.open('who');
  showToast(getTranslator().t('who.signedOut'));
}

export function openMode(mode: GameMode): void {
  setSession({ mode });
  game.open('mode');
}

/** The account of this platform, null when the build or the phone has none. */
export function accountProvider(): AccountProvider | null {
  if (!gameDevice.isGameAccountAvailable()) return null;
  return Platform.OS === 'ios' ? 'gameCenter' : 'playGames';
}

/** A disk that does not answer must not keep the player in the game. */
const SAVE_WAIT_MS = 1000;

/** Closes the app on both platforms, also when the iPhone app runs on a Mac. */
export async function exitGame(): Promise<void> {
  await Promise.race([savesFinished(), wait(SAVE_WAIT_MS)]);
  gameDevice.exitApp();
}

/** Back of the phone and the arrow in the menu. */
export function goBack(): boolean {
  const { phase, screen, returnTo } = useSession.getState();
  if (phase === 'boot' || phase === 'over') return phase === 'over';
  if (phase === 'run') {
    game.pause();
    return true;
  }
  if (phase === 'pause') {
    void game.resume();
    return true;
  }
  if (phase === 'achievement') {
    game.showResults();
    return true;
  }
  if (phase === 'greeting') {
    game.open('home');
    return true;
  }
  if (phase === 'results') {
    game.open(useSession.getState().mode === 'free' ? 'home' : 'mode');
    return true;
  }
  if (screen === 'home' || !isSignedIn(useProfile.getState())) return false;
  setSession({ returnTo: 'home' });
  game.open(screen === 'unlock' ? 'mode' : returnTo);
  return true;
}

/** Connects the game to the phone. Returns the way to disconnect. */
export function listenToPhone(): () => void {
  void AccessibilityInfo.isReduceMotionEnabled().then((on) => {
    game.reducedMotion = on;
  });
  game.onTutorialEnd = (completed) => {
    if (!openPendingLink()) game.open(completed ? 'ready' : 'home');
  };
  whenNicknameLost(() => {
    setSession({ nicknameLost: true });
    if (useSession.getState().phase === 'menu') game.open('who');
  });
  const subscriptions = [
    AccessibilityInfo.addEventListener('reduceMotionChanged', (on) => {
      game.reducedMotion = on;
    }),
    AppState.addEventListener('change', (state) => {
      if (state === 'active') {
        game.startLoop();
        sound.resume();
        game.refreshDay();
        if (useSession.getState().phase === 'menu') void syncLeaderboard();
      } else {
        game.stopLoop();
      }
    }),
    BackHandler.addEventListener('hardwareBackPress', goBack),
    Linking.addEventListener('url', ({ url }) => handleLink(url)),
  ];
  void Linking.getInitialURL().then(handleLink);
  return () => subscriptions.forEach((s) => s.remove());
}

const NETWORK_WAIT_MS = 3000;

/** Every step is real work, nothing waits just for show. */
export async function boot(): Promise<void> {
  await Promise.all([profileReady(), loadTypeface().then((font) => game.view.setTypeface(font))]);
  const { t } = getTranslator();
  const step = async (progress: number, text: string): Promise<void> => {
    setSession({ loading: { progress, text, ready: progress === 1 } });
    // Lets the frame with the new progress out.
    await wait(0);
  };
  game.startLoop();
  detectTilt();
  sound.start();
  await step(0.1, t('boot.typeface'));
  const first = nextLevel(useProfile.getState());
  // The rest is generated when it is opened: one level takes a fraction of a second.
  const prepared = Math.min(5, LEVEL_COUNT - first + 1);
  for (let i = 0; i < prepared; i++) {
    await step(0.15 + (0.65 * (i + 1)) / prepared, t('boot.level', first + i));
    prepareLevel(first + i);
  }
  await step(0.85, t('boot.leaderboard'));
  await Promise.race([syncLeaderboard(), wait(NETWORK_WAIT_MS)]);
  await step(1, t('boot.ready'));
}
