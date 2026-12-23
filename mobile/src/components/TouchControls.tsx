import { useEffect, useRef, useState } from 'react';
import { StyleSheet, useWindowDimensions, View } from 'react-native';
import type { GestureResponderEvent, ViewStyle } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { pickButton, pickZone, touchInput, visibleControls } from '../game/controls';
import type { ButtonPlace } from '../game/controls';
import { Haptic, haptic } from '../game/device';
import { useTranslation } from '../i18n/translate';
import type { TranslationKey } from '../i18n/translate';
import { useProfile } from '../state/profile';
import { useSession } from '../state/session';
import type { ControlName } from '../state/session';
import { sp } from '../theme/metrics';
import { useColors } from '../theme/useColors';
import { Icon } from './Icon';
import { T } from './T';

const BUTTON = sp(60);
const GAP = sp(10);
const EDGE = sp(14);
const REACH = sp(62);
const FAINT = '#f4f4f059';
/** Below this a tap past the buttons is a miss, not a jump. */
const MISS_AREA = 0.72;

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

/** Buttons are placed by their centers, so the nearest one can be found for a finger. */
function placeButtons(width: number, height: number, bottomInset: number): ButtonPlace[] {
  const low = height - bottomInset - sp(18) - EDGE - BUTTON / 2;
  const high = low - BUTTON - GAP;
  const right = width - EDGE - BUTTON / 2;
  const left = right - BUTTON - GAP;
  return [
    { name: 'up', x: EDGE + BUTTON / 2, y: high },
    { name: 'down', x: EDGE + BUTTON / 2, y: low },
    { name: 'jump', x: (left + right) / 2, y: high },
    { name: 'left', x: left, y: low },
    { name: 'right', x: right, y: low },
  ];
}

const sameSet = (a: ReadonlySet<ControlName>, b: ReadonlySet<ControlName>): boolean =>
  a.size === b.size && [...a].every((name) => b.has(name));

/** Catches every finger on the screen during a run. Several may press at once and slide. */
export function TouchControls() {
  const { width, height } = useWindowDimensions();
  const { bottom } = useSafeAreaInsets();
  const { controls, tilt } = useProfile((s) => s);
  const tiltWorks = useSession((s) => s.tiltWorks);
  const counting = useSession((s) => s.countdown !== null);
  const highlight = useSession((s) => s.tutorial?.highlight);
  const mode = visibleControls(controls, tilt && tiltWorks);
  const buttons = placeButtons(width, height, bottom);
  const fingers = useRef(new Map<string, ControlName | null>());
  const [pressed, setPressed] = useState<ReadonlySet<ControlName>>(new Set());

  useEffect(() => () => touchInput.clear(), []);

  const pick = (x: number, y: number, finger: string): ControlName | null => {
    const known = fingers.current.has(finger);
    const current = fingers.current.get(finger) ?? null;
    if (mode === 'zones') return pickZone(x / width, y / height, current);
    // A tap on the road stays a jump wherever the finger slides.
    if (mode === 'none' || (known && current === 'jump')) return 'jump';
    const button = pickButton(buttons, x, y, REACH, known ? current : undefined);
    if (button || known) return button;
    return y / height < MISS_AREA ? 'jump' : null;
  };

  const update = ({ nativeEvent }: GestureResponderEvent): void => {
    const before = fingers.current;
    const next = new Map<string, ControlName | null>();
    for (const { identifier, pageX, pageY } of nativeEvent.touches) {
      const finger = String(identifier);
      next.set(finger, pick(pageX, pageY, finger));
      if (!before.has(finger)) haptic(Haptic.Tick);
    }
    fingers.current = next;
    const names = new Set([...next.values()].filter((name) => name !== null));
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
      {mode === 'zones' &&
        CONTROLS.map((name) => (
          <Zone
            key={name}
            name={name}
            shown={counting}
            pressed={pressed.has(name)}
            highlighted={highlight?.includes(name) ?? false}
          />
        ))}
      {mode === 'buttons' &&
        buttons.map((place) => (
          <PadButton
            key={place.name}
            place={place}
            pressed={pressed.has(place.name)}
            highlighted={highlight?.includes(place.name) ?? false}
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

interface PadButtonProps {
  place: ButtonPlace;
  pressed: boolean;
  highlighted: boolean;
}

function PadButton({ place: { name, x, y }, pressed, highlighted }: PadButtonProps) {
  const { ink, hot } = useColors();
  return (
    <View
      pointerEvents="none"
      style={[
        styles.button,
        { left: x - BUTTON / 2, top: y - BUTTON / 2 },
        name === 'jump' && styles.round,
        (pressed || highlighted) && { borderColor: hot },
        pressed && styles.buttonPressed,
      ]}
    >
      <Icon name={name} size={6.75} color={pressed ? hot : ink} />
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
  button: {
    position: 'absolute',
    width: BUTTON,
    height: BUTTON,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: FAINT,
    backgroundColor: '#00000059',
    alignItems: 'center',
    justifyContent: 'center',
  },
  round: { borderRadius: BUTTON / 2 },
  buttonPressed: { backgroundColor: '#f4f4f02e' },
});
