import { useEffect, useRef, useState } from 'react';
import { StyleSheet, useWindowDimensions, View } from 'react-native';
import type { GestureResponderEvent, ViewStyle } from 'react-native';
import { pickZone, touchInput } from '../game/controls';
import { Haptic, haptic } from '../game/device';
import { useTranslation } from '../i18n/translate';
import type { TranslationKey } from '../i18n/translate';
import { useSession } from '../state/session';
import type { ControlName } from '../state/session';
import { sp } from '../theme/metrics';
import { useColors } from '../theme/useColors';
import { Icon } from './Icon';
import { T } from './T';

const FAINT = '#f4f4f059';

const NAMES: Record<ControlName, TranslationKey> = {
  up: 'control.faster',
  down: 'control.slower',
  left: 'control.left',
  right: 'control.right',
  jump: 'control.jump',
};

const ZONES: Record<ControlName, ViewStyle> = {
  up: { top: 4, bottom: '60.4%', left: 6, right: 6, alignItems: 'flex-end' },
  down: { top: '84.4%', bottom: 6, left: 6, right: 6, alignItems: 'flex-start' },
  left: { top: '40.4%', bottom: '16.4%', left: 6, right: '68.7%', flexDirection: 'column' },
  jump: { top: '40.4%', bottom: '16.4%', left: '32.7%', right: '32.7%', flexDirection: 'column' },
  right: { top: '40.4%', bottom: '16.4%', left: '68.7%', right: 6, flexDirection: 'column' },
};
const CONTROLS = Object.keys(NAMES) as ControlName[];

const sameSet = (a: ReadonlySet<ControlName>, b: ReadonlySet<ControlName>): boolean =>
  a.size === b.size && [...a].every((name) => b.has(name));

/** Catches every finger on the screen during a run. Any touch jumps while the phone steers. */
export function TouchControls() {
  const { width, height } = useWindowDimensions();
  const tilting = useSession((s) => s.tiltWorks);
  const counting = useSession((s) => s.countdown !== null);
  const highlight = useSession((s) => s.tutorial?.highlight);
  const fingers = useRef(new Map<string, ControlName>());
  const [pressed, setPressed] = useState<ReadonlySet<ControlName>>(new Set());

  useEffect(() => () => touchInput.clear(), []);

  const pick = (x: number, y: number, finger: string): ControlName =>
    tilting ? 'jump' : pickZone(x / width, y / height, fingers.current.get(finger) ?? null);

  const update = ({ nativeEvent }: GestureResponderEvent): void => {
    const before = fingers.current;
    const next = new Map<string, ControlName>();
    for (const { identifier, pageX, pageY } of nativeEvent.touches) {
      const finger = String(identifier);
      next.set(finger, pick(pageX, pageY, finger));
      if (!before.has(finger)) haptic(Haptic.Tick);
    }
    // One more finger is one more jump, even if another one rests on the screen.
    if (tilting && [...next.keys()].some((finger) => !before.has(finger))) touchInput.clear();
    fingers.current = next;
    const names = new Set(next.values());
    touchInput.set(names);
    if (!sameSet(names, pressed)) setPressed(names);
  };

  return (
    <View
      style={styles.layer}
      testID="touch-controls"
      onTouchStart={update}
      onTouchMove={update}
      onTouchEnd={update}
      onTouchCancel={update}
    >
      {!tilting &&
        CONTROLS.map((name) => (
          <Zone
            key={name}
            name={name}
            shown={counting}
            pressed={pressed.has(name)}
            highlighted={highlight?.includes(name) ?? false}
          />
        ))}
    </View>
  );
}

interface ZoneProps {
  name: ControlName;
  /** The names of the areas are seen during the countdown. */
  shown: boolean;
  pressed: boolean;
  highlighted: boolean;
}

function Zone({ name, shown, pressed, highlighted }: ZoneProps) {
  const { t } = useTranslation();
  const { ink, hot } = useColors();
  const idleBorder = shown ? FAINT : 'transparent';
  const color = pressed ? hot : ink;
  return (
    <View
      pointerEvents="none"
      style={[
        styles.zone,
        ZONES[name],
        { borderColor: highlighted ? hot : idleBorder },
        pressed && styles.zonePressed,
      ]}
    >
      {(shown || pressed || highlighted) && (
        <>
          <Icon name={name} size={7.5} color={color} />
          <T bold color={color} center>
            {t(NAMES[name])}
          </T>
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  layer: { ...StyleSheet.absoluteFill, direction: 'ltr' },
  zone: {
    position: 'absolute',
    borderWidth: 1,
    borderStyle: 'dashed',
    borderRadius: 10,
    padding: sp(14),
    paddingBottom: sp(24),
    gap: sp(10),
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
  },
  zonePressed: { backgroundColor: '#f4f4f01f' },
});
