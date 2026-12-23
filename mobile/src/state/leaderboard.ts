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

/** The answer may be late: by now the player may already have another nickname. */
function reportLost(nickname: string): void {
  const { nickname: current, update } = useProfile.getState();
  if (current !== nickname) return;
  update({ nicknameConfirmed: false });
  onNicknameLost();
}

async function confirmNickname(): Promise<boolean> {
  const { playerId, nickname, nicknameConfirmed, update } = useProfile.getState();
  if (!nickname) return false;
  if (nicknameConfirmed) return true;
  try {
    await api.claimNickname({ playerId, nickname });
  } catch (error) {
    if (error instanceof ApiFailure && error.code === 'nicknameTaken') reportLost(nickname);
    return false;
  }
  if (useProfile.getState().nickname === nickname) update({ nicknameConfirmed: true });
  return true;
}

async function sendScores(): Promise<void> {
  const { playerId, nickname, unsent } = useProfile.getState();
  for (const [key, score] of Object.entries(unsent)) {
    try {
      await api.submitScore({ playerId, nickname, ...boardParams(key), ...score });
    } catch (error) {
      if (!(error instanceof ApiFailure) || error.code === 'offline') return;
      if (error.code === 'nicknameTaken') {
        reportLost(nickname);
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

/** Resolves with false when the server did not answer. */
async function loadBoard(kind: BoardKind): Promise<boolean> {
  const key = boardKey(kind);
  try {
    const { playerId } = useProfile.getState();
    const board = await api.leaderboard({ playerId, ...boardParams(key) });
    setState((s) => ({ boards: { ...s.boards, [key]: board } }));
    return true;
  } catch {
    return false;
  }
}

async function syncOnce(): Promise<void> {
  if (await confirmNickname()) await sendScores();
  setState({ loading: true });
  const loaded = await Promise.all([loadBoard('free'), loadBoard('daily')]);
  setState({ loading: false, online: loaded.every(Boolean) });
}

let syncing: Promise<void> | null = null;
let again = false;
/** Claims the nickname, sends the waiting records and refreshes both boards. */
export function syncLeaderboard(): Promise<void> {
  if (!hasServer) return Promise.resolve();
  // What changed during a sync may have missed its step.
  if (syncing) again = true;
  syncing ??= (async () => {
    do {
      again = false;
      await syncOnce();
    } while (again);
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
