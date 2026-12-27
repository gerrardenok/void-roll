import { useEffect, useState } from 'react';
import { Pressable, StatusBar, StyleSheet, View } from 'react-native';
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';
import { GameCanvas } from './src/components/GameCanvas';
import {
  CountdownOverlay,
  Hud,
  LeanIndicator,
  Toast,
  TutorialPanel,
} from './src/components/Overlays';
import { Letter, Logo } from './src/components/Logo';
import { TouchControls } from './src/components/TouchControls';
import { game } from './src/game/engine';
import { boot, listenToPhone } from './src/game/flow';
import { useTranslation } from './src/i18n/translate';
import { AchievementScreen } from './src/screens/AchievementScreen';
import { BootScreen } from './src/screens/BootScreen';
import { GreetingScreen } from './src/screens/GreetingScreen';
import { MenuPanel } from './src/screens/MenuPanel';
import { useSession } from './src/state/session';
import { UI } from './src/theme/palette';
import { sp } from './src/theme/metrics';
import { useFestive } from './src/theme/useFestive';

export default function App() {
  const [failure, setFailure] = useState<Error | null>(null);
  useEffect(() => {
    const disconnect = listenToPhone();
    boot().catch(setFailure);
    return disconnect;
  }, []);
  // Nothing works without the font and the renderer, so it is better to say it.
  if (failure) throw failure;
  return (
    <SafeAreaProvider>
      <StatusBar hidden />
      <Game />
    </SafeAreaProvider>
  );
}

function Game() {
  const { rtl } = useTranslation();
  const phase = useSession((s) => s.phase);
  return (
    <View style={[styles.root, { direction: rtl ? 'rtl' : 'ltr' }]}>
      <GameCanvas />
      <Layers />
      {phase !== 'boot' && <Toast />}
    </View>
  );
}

function Layers() {
  const phase = useSession((s) => s.phase);
  const loaded = useSession((s) => s.loading.text !== '');
  switch (phase) {
    case 'boot':
      return loaded ? <BootScreen /> : null;
    case 'run':
      return (
        <>
          <CountdownOverlay />
          <TouchControls />
          <LeanIndicator />
          <Hud />
          <TutorialPanel />
        </>
      );
    case 'over':
      return <Hud />;
    case 'achievement':
      return <AchievementScreen />;
    case 'greeting':
      return <GreetingScreen />;
    case 'menu':
    case 'pause':
    case 'results':
      return (
        <>
          <HomeHeader />
          <MenuPanel />
        </>
      );
  }
}

/** The logo of the home screen. On holidays a letter waits in the other corner. */
function HomeHeader() {
  const { t } = useTranslation();
  const { top } = useSafeAreaInsets();
  const festive = useFestive();
  const visible = useSession((s) => s.phase === 'menu' && s.screen === 'home');
  if (!visible) return null;
  const read = (): void => game.openGreeting();
  return (
    <View pointerEvents="box-none" style={[styles.header, { top: Math.max(sp(14), top) }]}>
      <Pressable disabled={!festive} accessible={false} testID="logo" onPress={read}>
        <Logo size={34} />
      </Pressable>
      {festive && <Letter label={t('greeting.open')} onPress={read} />}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: UI.background },
  header: {
    position: 'absolute',
    start: sp(16),
    end: sp(16),
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
});
