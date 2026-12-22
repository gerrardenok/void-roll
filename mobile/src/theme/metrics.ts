import { clamp } from '@void-roll/level-generator';
import { Dimensions, StyleSheet } from 'react-native';

const { width, height } = Dimensions.get('window');
/** The interface is designed for a screen this wide, other phones get it larger or smaller. */
const DESIGN_WIDTH = 402;
const scale = clamp(Math.min(width, height) / DESIGN_WIDTH, 0.8, 1.15);

/** Size on the screen for a size in the design. */
export const sp = (size: number): number => Math.round(size * scale * 2) / 2;
/** Short phones get lower maps, so the button stays in sight. */
export const isShort = height < 700;
export const HAIRLINE = Math.max(1, StyleSheet.hairlineWidth);
/** Everything that can be pressed is at least this high. */
export const TOUCH = Math.max(44, sp(44));
/** Letters may grow with the settings of the phone, but not break the layout. */
export const MAX_FONT_SCALE = 1.2;
