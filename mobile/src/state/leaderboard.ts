import type { Leaderboard } from '@void-roll/api-contract';
import { create } from 'zustand';
import { api, ApiFailure, hasServer } from '../api/client';
import { isoDay } from '../utils/format';
import { useProfile } from './profile';
import type { BoardKind } from './types';

/** Boards are kept under `free`, or under the day of a daily track. */
const FREE = 'free';
export const boardKey = (kind: BoardKind, day = isoDay()): string =>
  kind === 'daily' ? day : FREE;
const boardParams = (key: string) =>
  key === FREE ? { board: 'free' as const } : { board: 'daily' as const, day: key };

interface LeaderboardState {
  boards: Record<string, Leaderboard>;
  loading: boolean;
  /** The last request reached the server. */
  online: boolean;
}

export const useLeaderboard = create<LeaderboardState>()(() => ({
  boards: {},
  loading: false,
  online: hasServer,
}));
const { setState, getState } = useLeaderboard;

const nobodyListens = (): void => undefined;
let onNicknameLost = nobodyListens;
/** Somebody took the nickname while this phone was offline. */
export const whenNicknameLost = (listener: () => void): void => {
  onNicknameLost = listener;
};

async function confirmNickname(): Promise<boolean> {
  const { playerId, nickname, nicknameConfirmed, update } = useProfile.getState();
  if (!nickname) return false;
  if (nicknameConfirmed) return true;
  try {
    await api.claimNickname({ playerId, nickname });
  } catch (error) {
    if (error instanceof ApiFailure && error.code === 'nicknameTaken') onNicknameLost();
    return false;
  }
  if (useProfile.getState().nickname === nickname) update({ nicknameConfirmed: true });
  return true;
}

async function sendScores(): Promise<void> {
  if (!Object.keys(useProfile.getState().unsent).length || !(await confirmNickname())) return;
  const { playerId, nickname, unsent } = useProfile.getState();
  for (const [key, score] of Object.entries(unsent)) {
    try {
      await api.submitScore({ playerId, nickname, ...boardParams(key), ...score });
    } catch (error) {
      if (!(error instanceof ApiFailure) || error.code === 'offline') return;
      if (error.code === 'nicknameTaken') {
        useProfile.getState().update({ nicknameConfirmed: false });
        onNicknameLost();
        return;
      }
      // The server will never take this one.
      console.warn('The score was refused', error.code);
    }
    const { [key]: current, ...rest } = useProfile.getState().unsent;
    // A better run may have come while this one was on its way.
    if (current === score) useProfile.getState().update({ unsent: rest });
  }
}

export async function loadBoard(kind: BoardKind): Promise<void> {
  const key = boardKey(kind);
  setState({ loading: true });
  try {
    const { playerId } = useProfile.getState();
    const board = await api.leaderboard({ playerId, ...boardParams(key) });
    setState((s) => ({ boards: { ...s.boards, [key]: board }, online: true }));
  } catch {
    setState({ online: false });
  } finally {
    setState({ loading: false });
  }
}

let syncing: Promise<void> | null = null;
/** Claims the nickname, sends the waiting records and refreshes both boards. */
export function syncLeaderboard(): Promise<void> {
  if (!hasServer) return Promise.resolve();
  syncing ??= (async () => {
    await confirmNickname();
    await sendScores();
    await Promise.all([loadBoard('free'), loadBoard('daily')]);
  })().finally(() => {
    syncing = null;
  });
  return syncing;
}

export interface BoardRow {
  rank: number;
  nickname: string;
  distance: number;
  me: boolean;
}
export interface BoardView {
  rows: BoardRow[];
  total: number;
  me: BoardRow | null;
}

/** The board of the server with the own record of this phone, even if it is not sent yet. */
export function viewBoard(
  board: Leaderboard | undefined,
  nickname: string,
  mine: number | null,
): BoardView {
  const others = (board?.entries ?? []).filter((e) => !e.me);
  if (mine === null) return { rows: others, total: board?.total ?? 0, me: null };
  const above = others.filter((e) => e.distance >= mine).length;
  // Below the loaded rows only the server knows the place.
  const rank =
    above === others.length && board?.me ? Math.max(board.me.rank, above + 1) : above + 1;
  const me = { rank, nickname, distance: mine, me: true };
  const total = (board?.total ?? 0) + (board?.me ? 0 : 1);
  const rows = [...others.slice(0, above), me, ...others.slice(above)].map((row, i) =>
    row.me ? row : { ...row, rank: i + 1 },
  );
  return { rows, total: Math.max(total, rank), me };
}

export const rivalsOn = (kind: BoardKind, day: string): BoardRow[] =>
  (getState().boards[boardKey(kind, day)]?.entries ?? []).filter((e) => !e.me);
