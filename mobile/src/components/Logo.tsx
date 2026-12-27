import { useEffect, useState } from 'react';
import { Animated, Easing, Pressable, StyleSheet, useWindowDimensions, View } from 'react-native';
import { sound } from '../audio/director';
import { game } from '../game/engine';
import { FESTIVE } from '../render/festiveShapes';
import type { FestiveName } from '../render/festiveShapes';
import { festivePicture } from '../render/images';
import { MAX_FONT_SCALE, sp } from '../theme/metrics';
import { useFestive } from '../theme/useFestive';
import { T } from './T';

/** VOID//ROLL. The holidays only hang things on it, its size and place stay. */
export function Logo({ size }: { size: number }) {
  const festive = useFestive();
  return (
    <View style={styles.logo} accessible accessibilityRole="image" accessibilityLabel="VOID//ROLL">
      <T bold ltr size={size} style={{ letterSpacing: sp(size * -0.04) }}>
        VOID//R
        <T bold ltr size={size} color={festive ? 'transparent' : undefined}>
          O
        </T>
        LL
      </T>
      {festive && <Decorations size={size} />}
    </View>
  );
}

/** Goes from 0 to 1 and back forever, or stays at 0 when the phone asks for less motion. */
function usePulse(duration: number, rest = 0): Animated.Value {
  const value = useState(() => new Animated.Value(0))[0];
  useEffect(() => {
    if (game.reducedMotion) return undefined;
    const go = (toValue: number): Animated.CompositeAnimation =>
      Animated.timing(value, {
        toValue,
        duration,
        easing: Easing.inOut(Easing.quad),
        useNativeDriver: true,
      });
    const loop = Animated.loop(Animated.sequence([Animated.delay(rest), go(1), go(0)]));
    loop.start();
    return () => loop.stop();
  }, [value, duration, rest]);
  return value;
}

function Decorations({ size }: { size: number }) {
  const { fontScale } = useWindowDimensions();
  const pulse = usePulse(1200);
  const unit = (sp(size) * Math.min(fontScale, MAX_FONT_SCALE)) / 100;
  const layer = (name: FestiveName, opacity: Animated.AnimatedInterpolation<number> | 1) => {
    const { uri, width, height } = festivePicture(name, unit);
    const [left, top] = FESTIVE[name].box;
    return (
      <Animated.Image
        accessible={false}
        source={{ uri }}
        fadeDuration={0}
        style={[styles.layer, { left: left * unit, top: top * unit, width, height, opacity }]}
      />
    );
  };
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      {layer('evenLamps', pulse.interpolate({ inputRange: [0, 1], outputRange: [1, 0.45] }))}
      {layer('oddLamps', pulse.interpolate({ inputRange: [0, 1], outputRange: [0.45, 1] }))}
      {layer('things', 1)}
    </View>
  );
}

/** The letter with the New Year greeting. It moves a little from time to time. */
export function Letter({ label, onPress }: { label: string; onPress: () => void }) {
  const pulse = usePulse(200, 1900);
  const { uri, width, height } = festivePicture('letter', sp(40) / 62);
  const rotate = pulse.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '-5deg'] });
  const scale = pulse.interpolate({ inputRange: [0, 1], outputRange: [1, 1.08] });
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      testID="letter"
      onPress={() => {
        sound.play('tap');
        onPress();
      }}
      style={styles.letter}
    >
      <Animated.Image
        accessible={false}
        source={{ uri }}
        fadeDuration={0}
        style={{ width, height, transform: [{ rotate }, { scale }] }}
      />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  // The things hang on the left side of the letters in every language.
  logo: { direction: 'ltr' },
  layer: { position: 'absolute' },
  /** Larger than the picture for the finger, but the line of the logo stays as high as it is. */
  letter: {
    width: sp(56),
    height: sp(56),
    marginVertical: sp(-10),
    alignItems: 'flex-end',
    justifyContent: 'center',
  },
});
