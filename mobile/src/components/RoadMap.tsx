import { SkiaPictureView } from '@shopify/react-native-skia';
import { useEffect, useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { game } from '../game/engine';
import { planOf, planOfTrail, trailOf } from '../game/trail';
import type { RoadPlan } from '../game/trail';
import { useTranslation } from '../i18n/translate';
import { roadPicture } from '../render/roadPicture';
import { useSession } from '../state/session';
import { isShort, sp } from '../theme/metrics';
import { useColors } from '../theme/useColors';

interface RoadMapProps {
  plan: RoadPlan;
  height: number;
}

/** A still road from above, as wide as its place. */
export function RoadMap({ plan, height }: RoadMapProps) {
  const { t } = useTranslation();
  const colors = useColors();
  const [width, setWidth] = useState(0);
  const pointHeight = sp(isShort ? height * 0.72 : height);
  const picture = useMemo(
    () =>
      width ? roadPicture(plan, { width, height: pointHeight, colors, turn: true }) : undefined,
    [plan, width, pointHeight, colors],
  );
  return (
    <View
      accessible
      accessibilityRole="image"
      accessibilityLabel={t('map.label')}
      onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
      style={[styles.map, { height: pointHeight }]}
    >
      {picture && <SkiaPictureView picture={picture} style={StyleSheet.absoluteFill} />}
    </View>
  );
}

const MINI_SIZE = sp(64);
const REFRESH_MS = 200;

/** The road with the ball on it. An endless road shows only what was rolled. */
export function MiniMap() {
  const colors = useColors();
  const spec = useSession((s) => s.spec);
  const [distance, setDistance] = useState(0);
  useEffect(() => {
    const timer = setInterval(() => setDistance(game.current?.distance ?? 0), REFRESH_MS);
    return () => clearInterval(timer);
  }, []);
  const endless = spec?.kind === 'free' || spec?.kind === 'tutorial';
  const fixedPlan = useMemo(
    () => (spec && !endless && game.current ? planOf(game.current.track) : null),
    [spec, endless],
  );
  const picture = useMemo(() => {
    const sim = game.current;
    if (!sim) return undefined;
    const plan = fixedPlan ?? planOfTrail(trailOf(sim));
    return roadPicture(plan, { width: MINI_SIZE, height: MINI_SIZE, colors, distance });
  }, [fixedPlan, distance, colors]);
  return <SkiaPictureView accessible={false} picture={picture} style={styles.mini} />;
}

const styles = StyleSheet.create({
  map: { width: '100%', marginBottom: sp(10) },
  mini: { width: MINI_SIZE, height: MINI_SIZE },
});
