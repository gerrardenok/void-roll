import { Image } from 'react-native';
import { ballPicture, brandPicture, iconPicture } from '../render/images';
import type { BrandName, IconName } from '../render/iconShapes';
import { sp } from '../theme/metrics';
import { useColors } from '../theme/useColors';

interface IconProps {
  name: IconName;
  /** Height of one character. */
  size?: number;
  color?: string;
}

/** Decoration only: the text next to it says the same. */
export function Icon({ name, size = 5.5, color }: IconProps) {
  const { ink } = useColors();
  const { uri, width, height } = iconPicture(name, sp(size));
  return (
    <Image
      accessible={false}
      source={{ uri }}
      style={{ width, height, tintColor: color ?? ink }}
      fadeDuration={0}
    />
  );
}

export function BrandIcon({ name, size = 24 }: { name: BrandName; size?: number }) {
  const { ink } = useColors();
  const side = sp(size);
  const { uri } = brandPicture(name, side);
  return (
    <Image
      accessible={false}
      source={{ uri }}
      style={{ width: side, height: side, tintColor: ink }}
      fadeDuration={0}
    />
  );
}

export function BallPreview({ pattern, size }: { pattern: number; size: number }) {
  const colors = useColors();
  const side = sp(size);
  const { uri } = ballPicture(pattern, colors, side);
  return (
    <Image
      accessible={false}
      source={{ uri }}
      style={{ width: side, height: side }}
      fadeDuration={0}
    />
  );
}
