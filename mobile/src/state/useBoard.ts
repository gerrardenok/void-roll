import { useMemo } from 'react';
import { isoDay } from '../utils/format';
import { boardKey, useLeaderboard, viewBoard } from './leaderboard';
import type { BoardView } from './leaderboard';
import { useProfile } from './profile';
import type { BoardKind } from './types';

export function useBoard(kind: BoardKind): BoardView {
  const nickname = useProfile((s) => s.nickname);
  const mine = useProfile((s) =>
    kind === 'daily' ? (s.records.daily[isoDay()] ?? null) : s.records.free,
  );
  const board = useLeaderboard((s) => s.boards[boardKey(kind)]);
  return useMemo(() => viewBoard(board, nickname, mine), [board, nickname, mine]);
}
