import { useEffect, useState } from 'react';
import { AccessibilityInfo, Animated, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { joystickOffset, isTilting, touchInput } from '../game/controls';
import { tilt } from '../game/device';
import { game } from '../game/engine';
import { TUTORIAL_STEPS } from '../game/tutorial';
import { useTranslation } from '../i18n/translate';
import { useSession } from '../state/session';
import { sp } from '../theme/metrics';
import { UI } from '../theme/palette';
import { useColors } from '../theme/useColors';
import { Button } from './Button';
import { Icon } from './Icon';
import { MiniMap } from './RoadMap';
import { T } from './T';

const useTopInset = (): number => Math.max(sp(12), useSafeAreaInsets().top);

/** Score, speed, the map and the pause. */
export function Hud() {
  const { t } = useTranslation();
  const top = useTopInset();
  const { score, details } = useSession((s) => s.hud);
  const step = useSession((s) => s.tutorial?.step);
  const running = useSession((s) => s.phase === 'run');
  const lesson =
    step === undefined ? '' : `${Math.min(step + 1, TUTORIAL_STEPS)}/${TUTORIAL_STEPS}`;
  return (
    <View pointerEvents="box-none" style={[styles.hud, { paddingTop: top }]}>
      <View style={styles.grow} pointerEvents="none">
        <T bold size={36} testID="score" numberOfLines={1} adjustsFontSizeToFit>
          {score || lesson}
        </T>
        <T style={styles.shadow}>{details}</T>
      </View>
      <MiniMap />
      {running && (
        <Button
          label={t('common.pause')}
          testID="pause"
          effect="back"
          onPress={() => game.pause()}
          style={styles.pause}
        >
          <Icon name="pause" />
        </Button>
      )}
    </View>
  );
}

const TOAST_MS = 1700;

export function Toast() {
  const toast = useSession((s) => s.toast);
  const learning = useSession((s) => s.tutorial !== null);
  const opacity = useState(() => new Animated.Value(0))[0];
  useEffect(() => {
    if (!toast) return undefined;
    AccessibilityInfo.announceForAccessibility(toast.text);
    const timing = (toValue: number, duration: number): Animated.CompositeAnimation =>
      Animated.timing(opacity, { toValue, duration, useNativeDriver: true });
    const longer = Math.max(TOAST_MS, toast.text.length * 55);
    const animation = Animated.sequence([timing(1, 120), Animated.delay(longer), timing(0, 300)]);
    animation.start();
    return () => animation.stop();
  }, [toast, opacity]);
  return (
    <Animated.View
      pointerEvents="none"
      style={[styles.toast, learning && styles.lowToast, { opacity }]}
    >
      <T bold size={21} center style={styles.shadow} testID="toast">
        {toast?.text ?? ''}
      </T>
    </Animated.View>
  );
}

export function CountdownOverlay() {
  const countdown = useSession((s) => s.countdown);
  const tilting = useSession((s) => s.tiltWorks);
  if (!countdown) return null;
  const { number, title, text } = countdown;
  return (
    <View pointerEvents="none" style={[styles.countdown, !tilting && styles.aboveAreas]}>
      <T bold size={number === null ? 56 : 128} center numberOfLines={1} adjustsFontSizeToFit>
        {number ?? title}
      </T>
      <T size={17} center style={[styles.countdownText, !tilting && styles.textAboveAreas]}>
        {text}
      </T>
    </View>
  );
}

/** Only its button takes touches, the rest of them steer the ball. */
export function TutorialPanel() {
  const { t } = useTranslation();
  const { hot, ink } = useColors();
  const top = useTopInset();
  const tutorial = useSession((s) => s.tutorial);
  const counting = useSession((s) => s.countdown !== null);
  if (!tutorial || counting) return null;
  const { step, text, done } = tutorial;
  return (
    <View
      pointerEvents="box-none"
      style={[styles.tutorial, { top: top + sp(74) }, done && { borderColor: ink }]}
    >
      <View pointerEvents="none">
        <T bold size={17} accessibilityLiveRegion="polite" style={styles.tutorialText}>
          {text}
        </T>
      </View>
      <View style={styles.tutorialFoot} pointerEvents="box-none">
        <View pointerEvents="none">
          <T bold ltr color={hot} accessible={false}>
            {'#'.repeat(step).padEnd(TUTORIAL_STEPS, '-')}
          </T>
        </View>
        <Button
          size={13}
          title={t('tutorial.finish')}
          testID="finish-tutorial"
          onPress={() => game.finishTutorial(false)}
        />
      </View>
    </View>
  );
}

const JOYSTICK = sp(74);
const DOT = sp(14);

/** Shows how the phone is tilted. */
export function LeanIndicator() {
  const { hot } = useColors();
  const { bottom } = useSafeAreaInsets();
  const visible = useSession((s) => s.phase === 'run' && s.tiltWorks);
  const dot = useState(() => new Animated.ValueXY())[0];
  useEffect(() => {
    if (!visible) return undefined;
    let request = 0;
    const move = (): void => {
      request = requestAnimationFrame(move);
      const radius = (JOYSTICK - DOT) / 2;
      dot.setValue({
        x: joystickOffset(touchInput.steer || tilt.steer, radius),
        y: joystickOffset(-(touchInput.throttle || tilt.throttle), radius),
      });
    };
    move();
    return () => cancelAnimationFrame(request);
  }, [visible, dot]);
  if (!visible || !isTilting()) return null;
  return (
    <View pointerEvents="none" style={[styles.joystick, { bottom: bottom + sp(22) }]}>
      <View style={[styles.axis, styles.vertical]} />
      <View style={[styles.axis, styles.horizontal]} />
      <Animated.View
        style={[styles.dot, { backgroundColor: hot, transform: dot.getTranslateTransform() }]}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  grow: { flex: 1 },
  hud: {
    position: 'absolute',
    left: 0,
    right: 0,
    top: 0,
    paddingHorizontal: sp(16),
    paddingBottom: sp(26),
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: sp(12),
    experimental_backgroundImage: 'linear-gradient(#000000 45%, #00000000)',
  },
  pause: { width: sp(48), height: sp(48), paddingHorizontal: 0 },
  shadow: {
    textShadowColor: UI.black,
    textShadowRadius: 6,
    textShadowOffset: { width: 0, height: 0 },
  },
  toast: { position: 'absolute', left: sp(16), right: sp(16), top: '21%' },
  // In the tutorial its panel takes the usual place.
  lowToast: { top: '42%' },
  countdown: {
    ...StyleSheet.absoluteFill,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: sp(32),
    backgroundColor: '#00000099',
  },
  // Without the sensor the names of the areas are seen too, so the text stands above them.
  aboveAreas: { paddingBottom: sp(110) },
  textAboveAreas: { position: 'absolute', top: '19%' },
  countdownText: { maxWidth: sp(320), marginTop: sp(10) },
  tutorial: {
    position: 'absolute',
    left: sp(16),
    right: sp(16),
    padding: sp(12),
    borderWidth: 1,
    borderRadius: 3,
    borderColor: UI.line,
    backgroundColor: '#000000cc',
  },
  tutorialText: { minHeight: sp(46), marginBottom: sp(6) },
  tutorialFoot: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: sp(8),
  },
  joystick: {
    position: 'absolute',
    alignSelf: 'center',
    width: JOYSTICK,
    height: JOYSTICK,
    borderWidth: 1,
    borderColor: '#f4f4f070',
    borderRadius: JOYSTICK / 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  axis: { position: 'absolute', backgroundColor: '#f4f4f070' },
  vertical: { width: 1, height: '100%' },
  horizontal: { height: 1, width: '100%' },
  dot: { width: DOT, height: DOT, borderRadius: DOT / 2 },
});
