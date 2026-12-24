import type { Leaderboard } from '@void-roll/api-contract';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { api } from '../src/api/client';
import {
  boardKey,
  placeOf,
  rivalsOn,
  syncLeaderboard,
  useLeaderboard,
  viewBoard,
  whenNicknameLost,
} from '../src/state/leaderboard';
import { useProfile } from '../src/state/profile';

const EMPTY: Leaderboard = { entries: [], total: 0, me: null };
const server = vi.fn<(route: string, body: unknown) => { status: number; body: unknown }>();
const lost = vi.fn();
const profile = () => useProfile.getState();
const routes = () => server.mock.calls.map(([route]) => route);

const answer = (path: string) => {
  if (path.includes('/v1/leaderboard')) return { status: 200, body: EMPTY };
  if (path.includes('/v1/nickname')) return { status: 200, body: { available: true } };
  return { status: 200, body: { best: 100 } };
};
const refuse = (status: number, error: string) => ({ status, body: { error, message: '' } });

beforeEach(() => {
  lost.mockReset();
  whenNicknameLost(lost);
  server.mockReset().mockImplementation(answer);
  vi.spyOn(console, 'warn').mockImplementation(() => undefined);
  vi.stubGlobal(
    'fetch',
    vi.fn((url: string, { method, body }: { method: string; body?: string }) => {
      const route = `${method} ${url.replace('https://server.test', '').split('?')[0]}`;
      const { status, body: json } = server(route, body && JSON.parse(body));
      return Promise.resolve({ status, json: () => Promise.resolve(json) });
    }),
  );
  useLeaderboard.setState({ boards: {}, loading: false, online: true, counted: {} });
  profile().update({ nickname: 'Neo', unsent: { free: { distance: 100, time: 20 } } });
});

describe('sync', () => {
  it('claims the nickname, sends the records and loads the boards', async () => {
    await syncLeaderboard();
    expect(routes().slice(0, 2)).toEqual(['POST /v1/nickname', 'POST /v1/scores']);
    expect(profile()).toMatchObject({ unsent: {}, nicknameConfirmed: true });
    expect(useLeaderboard.getState()).toMatchObject({ online: true, loading: false });
  });

  it.each([
    [401, 'unauthorized'],
    [404, 'notFound'],
    [429, 'internal'],
    [500, 'internal'],
  ])('keeps the records after %i', async (status, error) => {
    profile().update({ nicknameConfirmed: true });
    server.mockImplementation(() => refuse(status, error));
    await syncLeaderboard();
    expect(profile().unsent).toHaveProperty('free');
    expect(useLeaderboard.getState().online).toBe(false);
  });

  it('keeps the records without a network and after an unreadable answer', async () => {
    server.mockImplementation(() => {
      throw new Error('no network');
    });
    await syncLeaderboard();
    expect(profile().unsent).toHaveProperty('free');
    server.mockImplementation(() => ({ status: 200, body: 'what?' }));
    await syncLeaderboard();
    expect(profile().unsent).toHaveProperty('free');
  });

  it('drops only what the server will never take', async () => {
    server.mockImplementation((route) =>
      route === 'POST /v1/scores' ? refuse(422, 'implausibleScore') : answer(route),
    );
    await syncLeaderboard();
    expect(profile().unsent).toEqual({});
  });

  it('keeps a better run that came during the sending', async () => {
    let sent = 0;
    server.mockImplementation((route) => {
      if (route === 'POST /v1/scores' && !sent++) {
        profile().update({ unsent: { free: { distance: 200, time: 30 } } });
      }
      return answer(route);
    });
    await syncLeaderboard();
    expect(profile().unsent).toEqual({ free: { distance: 200, time: 30 } });
  });

  it('runs once more for what changed meanwhile', async () => {
    const first = syncLeaderboard();
    profile().update({ unsent: { '2026-01-01': { distance: 5, time: 3 } } });
    await Promise.all([first, syncLeaderboard()]);
    expect(profile().unsent).toEqual({});
  });

  it('reports a taken nickname once', async () => {
    server.mockImplementation((route) =>
      route === 'POST /v1/nickname' ? refuse(409, 'nicknameTaken') : answer(route),
    );
    await syncLeaderboard();
    expect(lost).toHaveBeenCalledTimes(1);
    expect(routes()).not.toContain('POST /v1/scores');
  });

  it('ignores a late answer about the previous nickname', async () => {
    server.mockImplementation((route) => {
      if (route !== 'POST /v1/nickname') return answer(route);
      profile().update({ nickname: 'Trinity' });
      return refuse(409, 'nicknameTaken');
    });
    await syncLeaderboard();
    expect(lost).not.toHaveBeenCalled();
  });

  it('gives up on a silent server', async () => {
    vi.useFakeTimers();
    vi.stubGlobal(
      'fetch',
      (_: string, { signal }: { signal: AbortSignal }) =>
        new Promise((_resolve, reject) => {
          signal.addEventListener('abort', () => reject(new Error('aborted')));
        }),
    );
    const request = expect(api.checkNickname({ playerId: 'x', nickname: 'Neo' })).rejects.toThrow(
      'offline',
    );
    await vi.advanceTimersByTimeAsync(8000);
    await request;
  });
});

describe('the place of a new record', () => {
  const place = (metres = 100) => placeOf(useLeaderboard.getState(), 'free', 'Neo', metres);
  const rival = (rank: number, distance: number) => ({
    rank,
    distance,
    nickname: `P${rank}`,
    me: false,
  });
  const board = { entries: [rival(1, 300), rival(2, 50)], total: 2, me: null };
  const withBoard = (route: string) =>
    route === 'GET /v1/leaderboard' ? { status: 200, body: board } : answer(route);

  it('is known only after the server has counted the record', async () => {
    server.mockImplementation(withBoard);
    expect(place()).toBeNull();
    await syncLeaderboard();
    expect(place()).toEqual({ rank: 2, total: 3 });
    // A later and better run waits for its own answer.
    expect(place(400)).toBeNull();
  });

  it('is unknown without a network', async () => {
    server.mockImplementation(() => {
      throw new Error('no network');
    });
    await syncLeaderboard();
    expect(place()).toBeNull();
  });
});

describe('viewBoard', () => {
  const entry = (rank: number, distance: number, me = false) => ({
    rank,
    nickname: me ? 'Neo' : `P${rank}`,
    distance,
    me,
  });
  const board: Leaderboard = {
    entries: [entry(1, 300), entry(2, 200), entry(3, 100)],
    total: 3,
    me: null,
  };

  it('shows the others when there is no record', () => {
    expect(viewBoard(board, 'Neo', null)).toEqual({ rows: board.entries, total: 3, me: null });
    expect(viewBoard(undefined, 'Neo', null)).toEqual({ rows: [], total: 0, me: null });
  });

  it('puts a record that is not sent yet in its place', () => {
    const view = viewBoard(board, 'Neo', 200);
    expect(view.rows.map((r) => r.nickname)).toEqual(['P1', 'P2', 'Neo', 'P3']);
    expect(view.rows.map((r) => r.rank)).toEqual([1, 2, 3, 4]);
    expect(view.total).toBe(4);
  });

  it('asks the server for a place below the loaded rows', () => {
    const view = viewBoard({ ...board, total: 90, me: entry(80, 5, true) }, 'Neo', 5);
    expect(view.me?.rank).toBe(80);
    expect(view.total).toBe(90);
  });

  it('finds rivals of a day', () => {
    const boards = { '2026-01-01': { ...board, entries: [entry(1, 9, true), entry(2, 5)] } };
    useLeaderboard.setState({ boards });
    expect(rivalsOn('daily', '2026-01-01').map((r) => r.nickname)).toEqual(['P2']);
    expect(rivalsOn('free', '2026-01-01')).toEqual([]);
    expect(boardKey('free')).toBe('free');
  });
});
