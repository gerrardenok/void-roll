import { useEffect, useState } from 'react';
import { StatusBar, StyleSheet, View } from 'react-native';
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';
import { GameCanvas } from './src/components/GameCanvas';
import {
  CountdownOverlay,
  Hud,
  LeanIndicator,
  Toast,
  TutorialPanel,
} from './src/components/Overlays';
import { T } from './src/components/T';
import { TouchControls } from './src/components/TouchControls';
import { boot, listenToPhone } from './src/game/flow';
import { useTranslation } from './src/i18n/translate';
import { AchievementScreen } from './src/screens/AchievementScreen';
import { BootScreen } from './src/screens/BootScreen';
import { MenuPanel } from './src/screens/MenuPanel';
import { useSession } from './src/state/session';
import { UI } from './src/theme/palette';
import { sp } from './src/theme/metrics';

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
    case 'menu':
    case 'pause':
    case 'results':
      return (
        <>
          <Logo />
          <MenuPanel />
        </>
      );
  }
}

function Logo() {
  const { top } = useSafeAreaInsets();
  const visible = useSession((s) => s.phase === 'menu' && s.screen === 'home');
  if (!visible) return null;
  return (
    <T bold ltr size={34} style={[styles.logo, { top: Math.max(sp(14), top) }]}>
      VOID//ROLL
    </T>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: UI.background },
  logo: { position: 'absolute', start: sp(16), letterSpacing: sp(-1.4) },
});
