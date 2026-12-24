import { useEffect, useRef, useState } from 'react';
import {
  KeyboardAvoidingView,
  ScrollView,
  StyleSheet,
  useWindowDimensions,
  View,
} from 'react-native';
import type { ScrollViewInstance } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { EffectName } from '../audio/effects';
import { Button } from '../components/Button';
import { WantMoreButton } from '../components/layout';
import { Icon } from '../components/Icon';
import { T } from '../components/T';
import { game } from '../game/engine';
import { goBack } from '../game/flow';
import { useTranslation } from '../i18n/translate';
import type { TranslationKey } from '../i18n/translate';
import type { IconName } from '../render/iconShapes';
import { saveDraft } from '../state/paths';
import { isSignedIn, useProfile } from '../state/profile';
import { setSession, showToast, useSession } from '../state/session';
import type { Screen, Session } from '../state/session';
import type { GameMode } from '../state/types';
import { sp } from '../theme/metrics';
import { UI } from '../theme/palette';
import { AboutScreen } from './AboutScreen';
import { BoardScreen } from './BoardScreen';
import { CustomizeFooter, CustomizeScreen } from './CustomizeScreen';
import { HomeScreen } from './HomeScreen';
import { LanguageScreen } from './LanguageScreen';
import { FreePage } from './mode/FreePage';
import { LevelsPage } from './mode/LevelsPage';
import { PathPage } from './mode/PathPage';
import { ReadyScreen } from './ReadyScreen';
import { ResultsScreen } from './ResultsScreen';
import { SettingsScreen } from './SettingsScreen';
import { UnlockScreen } from './UnlockScreen';
import { WhoScreen } from './WhoScreen';

const MODE_TITLES: Record<GameMode, TranslationKey> = {
  free: 'mode.free',
  level: 'mode.levels',
  path: 'mode.path',
};
const TITLES: Partial<Record<Screen, TranslationKey>> = {
  customize: 'menu.customize',
  board: 'menu.leaderboard',
  settings: 'menu.settings',
  language: 'settings.language',
  who: 'menu.signIn',
  about: 'menu.aboutTitle',
};

function titleOf({ phase, screen, mode }: Session): TranslationKey | null {
  if (phase === 'pause') return 'menu.paused';
  if (phase === 'results') return null;
  return screen === 'mode' ? MODE_TITLES[mode] : (TITLES[screen] ?? null);
}

/** The lower part of the screen with the menu. The scene goes on above it. */
export function MenuPanel() {
  const session = useSession();
  const { phase, screen, mode } = session;
  const { height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const scroll = useRef<ScrollViewInstance>(null);
  const [drawing, setDrawing] = useState(false);
  const source = useProfile((s) => s.pathSource);
  const page = `${phase}:${screen}:${mode}`;
  useEffect(() => scroll.current?.scrollTo({ y: 0, animated: false }), [page, source]);
  const maxHeight = Math.min(height * 0.76, height - insets.top - sp(58));
  // The lists of paths have any length, so all tabs get the height of the largest one.
  const fixed = phase === 'menu' && screen === 'mode' && mode === 'path';
  const withFooter = phase !== 'menu' || screen === 'mode';
  return (
    <KeyboardAvoidingView
      behavior="padding"
      pointerEvents="box-none"
      style={[styles.place, { paddingTop: insets.top }]}
    >
      <View
        testID={`panel-${phase === 'menu' ? screen : phase}`}
        style={[
          styles.panel,
          {
            maxHeight,
            height: fixed ? maxHeight : undefined,
            paddingBottom: Math.max(sp(16), insets.bottom),
          },
        ]}
        onLayout={(e) => setSession({ freeShare: 1 - e.nativeEvent.layout.height / height })}
      >
        <PanelHeader />
        <ScrollView
          ref={scroll}
          scrollEnabled={!drawing}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          alwaysBounceVertical={false}
          style={[styles.scroll, fixed && styles.fill]}
        >
          <PanelContent session={session} onDrawing={setDrawing} />
        </ScrollView>
        {withFooter && <PanelFooter />}
        {phase === 'menu' && screen === 'customize' && <CustomizeFooter />}
      </View>
    </KeyboardAvoidingView>
  );
}

function PanelHeader() {
  const { t, rtl } = useTranslation();
  const session = useSession();
  const signedIn = useProfile(isSignedIn);
  const title = titleOf(session);
  if (!title) return null;
  const { phase, screen, mode } = session;
  const canGoBack = phase === 'menu' && signedIn && !session.nicknameLost;
  return (
    <View style={styles.header}>
      {canGoBack && (
        <Button
          size={18}
          title={rtl ? '→' : '←'}
          label={t('common.back')}
          testID="back"
          effect="back"
          onPress={goBack}
          style={styles.back}
        />
      )}
      <T bold size={22} accessibilityRole="header" numberOfLines={1} style={styles.grow}>
        {t(title)}
      </T>
      {phase === 'menu' && screen === 'mode' && mode === 'level' && (
        <WantMoreButton what="levels" />
      )}
    </View>
  );
}

interface ContentProps {
  session: Session;
  onDrawing: (drawing: boolean) => void;
}

function PanelContent({ session, onDrawing }: ContentProps) {
  const { phase, screen, mode, result } = session;
  if (phase === 'pause') return <SettingsScreen paused />;
  if (phase === 'results') return result && <ResultsScreen result={result} />;
  switch (screen) {
    case 'home':
      return <HomeScreen />;
    case 'mode':
      if (mode === 'free') return <FreePage />;
      return mode === 'level' ? <LevelsPage /> : <PathPage onDrawing={onDrawing} />;
    case 'customize':
      return <CustomizeScreen />;
    case 'board':
      return <BoardScreen />;
    case 'settings':
      return <SettingsScreen />;
    case 'about':
      return <AboutScreen />;
    case 'language':
      return <LanguageScreen />;
    case 'who':
      return <WhoScreen />;
    case 'unlock':
      return <UnlockScreen />;
    case 'ready':
      return <ReadyScreen />;
  }
}

interface MainAction {
  title: string;
  icon: IconName | null;
  testID?: string;
  effect?: EffectName;
  disabled: boolean;
  run: () => void;
}

function useMainAction(): MainAction {
  const { t } = useTranslation();
  const { phase, screen, mode, spec, finishedWorld, upcomingLevel } = useSession();
  const drawing = useProfile((s) => s.pathSource === 'draw');
  const drawn = useProfile((s) => s.draft !== null);
  const play = { icon: 'play', disabled: false } as const;
  if (phase === 'pause') {
    return { ...play, title: t('action.resume'), run: () => void game.resume() };
  }
  if (phase === 'menu' && screen === 'mode' && mode === 'path' && drawing) {
    // A new path is saved first and rolled from the list.
    const save = (): void => {
      showToast(saveDraft());
      game.refreshPage();
    };
    const title = t('path.save');
    return { title, icon: null, testID: 'save-path', effect: 'tap', disabled: !drawn, run: save };
  }
  const run = (): void => void game.startRun();
  if (phase !== 'results') return { ...play, title: t('action.roll'), disabled: !spec, run };
  if (finishedWorld) {
    const celebrate = (): void => game.celebrate();
    return { ...play, icon: 'cup', title: t('action.newAchievement'), run: celebrate };
  }
  const title = upcomingLevel ? t('unit.level', upcomingLevel) : t('action.tryAgain');
  return { ...play, title, run };
}

const OTHER: Record<GameMode, readonly [TranslationKey, IconName]> = {
  free: ['common.menu', 'home'],
  level: ['action.allLevels', 'grid'],
  path: ['action.otherPath', 'route'],
};

/** The main button always stays in sight. */
function PanelFooter() {
  const { t } = useTranslation();
  const main = useMainAction();
  const phase = useSession((s) => s.phase);
  const learning = useSession((s) => s.spec?.kind === 'tutorial');
  const mode = useSession((s) => s.mode);
  const shownMode = learning ? 'free' : mode;
  const [other, otherIcon] = OTHER[shownMode];
  const leaveFor = (screen: Screen): void => {
    if (phase === 'pause') game.quit(screen);
    else game.open(screen);
  };
  return (
    <View style={styles.footer}>
      <Button
        kind="primary"
        size={17}
        title={main.title}
        disabled={main.disabled}
        testID={main.testID ?? 'go'}
        effect={main.effect ?? 'start'}
        onPress={main.run}
        style={phase === 'results' ? styles.largeMain : styles.main}
      >
        {main.icon && <Icon name={main.icon} color={UI.black} />}
      </Button>
      {phase !== 'menu' && (
        <View style={styles.row}>
          <Button
            title={t(other)}
            effect="back"
            testID="other"
            onPress={() => leaveFor(shownMode === 'free' ? 'home' : 'mode')}
            style={styles.grow}
          >
            <Icon name={otherIcon} />
          </Button>
          {shownMode !== 'free' && (
            <Button
              title={t('common.menu')}
              effect="back"
              onPress={() => leaveFor('home')}
              style={styles.grow}
            >
              <Icon name="home" />
            </Button>
          )}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  grow: { flex: 1 },
  place: { ...StyleSheet.absoluteFill, justifyContent: 'flex-end' },
  panel: {
    flexShrink: 1,
    paddingTop: sp(14),
    paddingHorizontal: sp(16),
    borderTopWidth: 1,
    borderColor: UI.line,
    backgroundColor: '#000000ee',
  },
  scroll: { flexGrow: 0, flexShrink: 1 },
  fill: { flexGrow: 1 },
  header: { flexDirection: 'row', alignItems: 'center', gap: sp(12), marginBottom: sp(10) },
  back: { width: 44, paddingHorizontal: 0 },
  footer: { paddingTop: sp(8), gap: sp(8) },
  main: { minHeight: sp(54) },
  largeMain: { minHeight: sp(72) },
  row: { flexDirection: 'row', gap: sp(8) },
});
