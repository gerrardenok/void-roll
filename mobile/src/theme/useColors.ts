import { useMemo } from 'react';
import { useProfile } from '../state/profile';
import { BALL_COLORS, DANGER_COLORS, WORLD_COLORS } from './palette';

export interface Colors {
  ink: string;
  hot: string;
  ball: string;
}

/** The interface wears the colors of the world too. */
export function useColors(): Colors {
  const { world, danger, ball } = useProfile((s) => s.skin);
  return useMemo(
    () => ({ ink: WORLD_COLORS[world], hot: DANGER_COLORS[danger], ball: BALL_COLORS[ball] }),
    [world, danger, ball],
  );
}
