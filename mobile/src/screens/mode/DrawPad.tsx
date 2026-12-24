import { SkiaPictureView } from '@shopify/react-native-skia';
import { shapeFromDrawing } from '@void-roll/level-generator';
import type { ScreenPoint } from '@void-roll/level-generator';
import { useEffect, useMemo, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import type { GestureResponderEvent } from 'react-native';
import { T } from '../../components/T';
import { game } from '../../game/engine';
import { planOf } from '../../game/trail';
import { useTranslation } from '../../i18n/translate';
import { linePicture, roadPicture } from '../../render/roadPicture';
import { startDraft } from '../../state/paths';
import { useProfile } from '../../state/profile';
import { showToast, useSession } from '../../state/session';
import { HAIRLINE, isShort, sp } from '../../theme/metrics';
import { UI } from '../../theme/palette';
import { useColors } from '../../theme/useColors';

const HEIGHT = sp(isShort ? 120 : 145);
const MIN_STEP = 3;

interface Props {
  /** The panel must not scroll away from under the finger. */
  onDrawing: (drawing: boolean) => void;
}

/** A line of the finger becomes a track. */
export function DrawPad({ onDrawing }: Props) {
  const { t } = useTranslation();
  const colors = useColors();
  const draft = useProfile((s) => s.draft);
  const trackId = useSession((s) => s.trackId);
  const [width, setWidth] = useState(0);
  const [line, setLine] = useState<ScreenPoint[] | null>(null);
  const points = useRef<ScreenPoint[]>([]);

  useEffect(() => () => onDrawing(false), [onDrawing]);

  const picture = useMemo(() => {
    if (!width) return undefined;
    const options = { width, height: HEIGHT, colors };
    if (line) return linePicture(line, options);
    const track = trackId ? game.current?.track : undefined;
    return draft && track?.options.mode === 'path'
      ? roadPicture(planOf(track), options)
      : undefined;
  }, [width, colors, line, draft, trackId]);

  const add = ({ nativeEvent }: GestureResponderEvent): void => {
    const { locationX, locationY } = nativeEvent;
    const last = points.current.at(-1);
    if (last && Math.hypot(locationX - last[0], locationY - last[1]) <= MIN_STEP) return;
    points.current = [...points.current, [locationX, locationY]];
    setLine(points.current);
  };
  const finish = (): void => {
    const shape = shapeFromDrawing(points.current, width);
    setLine(null);
    onDrawing(false);
    if (!shape) return;
    showToast(startDraft(shape));
    game.refreshPage();
  };

  return (
    <View
      testID="draw-pad"
      accessibilityLabel={t('path.drawLabel')}
      style={styles.pad}
      onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
      onStartShouldSetResponder={() => true}
      onMoveShouldSetResponder={() => true}
      onResponderTerminationRequest={() => false}
      onResponderGrant={(e) => {
        points.current = [];
        onDrawing(true);
        add(e);
      }}
      onResponderMove={add}
      onResponderRelease={finish}
      onResponderTerminate={finish}
    >
      <View pointerEvents="none" style={styles.content}>
        {picture ? (
          <SkiaPictureView picture={picture} style={StyleSheet.absoluteFill} />
        ) : (
          <T bold dim center>
            {t('path.drawHint')}
          </T>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  pad: {
    height: HEIGHT,
    borderWidth: HAIRLINE,
    borderColor: UI.line,
    borderRadius: 3,
    marginBottom: sp(10),
  },
  content: { ...StyleSheet.absoluteFill, justifyContent: 'center', padding: sp(16) },
});
