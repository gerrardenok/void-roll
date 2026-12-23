import { randomUUID } from 'node:crypto';
import {
  API_KEY_HEADER,
  errorSchema,
  leaderboardSchema,
  LEADERBOARD_SIZE,
  ROUTES,
} from '@void-roll/api-contract';
import type { Leaderboard, SubmitScore } from '@void-roll/api-contract';
import { describe, expect, inject, it } from 'vitest';
import { expectSpec } from './spec';

const url = inject('apiUrl');
const apiKey = inject('apiKey');
const DAY_MS = 86_400_000;
const dayFromNow = (days: number): string =>
  new Date(Date.now() + days * DAY_MS).toISOString().slice(0, 10);
const today = dayFromNow(0);

interface Answer {
  status: number;
  body: unknown;
}

async function call(path: string, init: RequestInit = {}, key = apiKey): Promise<Answer> {
  const response = await fetch(url + path, {
    ...init,
    headers: { [API_KEY_HEADER]: key, 'content-type': 'application/json' },
  });
  const answer = { status: response.status, body: await response.json() };
  expectSpec(path, init, answer);
  return answer;
}
const post = (path: string, body: object): Promise<Answer> =>
  call(path, { method: 'POST', body: JSON.stringify(body) });

const newPlayer = () => {
  const playerId = randomUUID();
  return { playerId, nickname: `p${playerId.replace(/-/g, '').slice(0, 12)}` };
};
const claim = (playerId: string, nickname: string) => post(ROUTES.nickname, { playerId, nickname });
const check = (playerId: string, nickname: string) =>
  call(`${ROUTES.nickname}?${new URLSearchParams({ playerId, nickname })}`);
const submit = (score: Partial<SubmitScore>) =>
  post(ROUTES.scores, { board: 'free', distance: 500, time: 40, ...score });

async function board(playerId: string, day?: string): Promise<Leaderboard> {
  const query = new URLSearchParams({
    playerId,
    board: day ? 'daily' : 'free',
    ...(day && { day }),
  });
  const { status, body } = await call(`${ROUTES.leaderboard}?${query}`);
  expect(status).toBe(200);
  return leaderboardSchema.parse(body);
}
const codeOf = ({ body }: Answer) => errorSchema.parse(body).error;

describe('access', () => {
  it('tells everybody that the server is alive', async () => {
    expect(await call(ROUTES.health, {}, '')).toEqual({ status: 200, body: { ok: true } });
  });

  it('refuses a missing or a wrong key', async () => {
    const path = `${ROUTES.leaderboard}?playerId=${randomUUID()}&board=free`;
    for (const key of ['', 'wrong', `${apiKey}x`]) {
      const answer = await call(path, {}, key);
      expect(answer.status).toBe(401);
      expect(codeOf(answer)).toBe('unauthorized');
    }
  });

  it('refuses broken input and says where it is wrong', async () => {
    const wrong = [
      await call(ROUTES.scores, { method: 'POST', body: '{' }),
      await submit({ ...newPlayer(), distance: -5 }),
      await submit({ ...newPlayer(), distance: 10.5 }),
      await submit({ ...newPlayer(), board: 'daily' }),
      await submit({ ...newPlayer(), day: today }),
      await submit({ playerId: 'not-an-id', nickname: 'Roller' }),
      await claim(randomUUID(), '   '),
      await claim(randomUUID(), 'a'.repeat(17)),
      await claim(randomUUID(), '<script>'),
    ];
    for (const answer of wrong) {
      expect(answer.status).toBe(400);
      expect(codeOf(answer)).toBe('invalidRequest');
    }
  });
});

describe('nicknames', () => {
  it('belong to whoever took them first, whatever the case and punctuation', async () => {
    const first = newPlayer();
    const second = newPlayer();
    expect((await check(second.playerId, first.nickname)).body).toEqual({ available: true });
    expect((await claim(first.playerId, first.nickname)).status).toBe(200);
    const similar = ` ${first.nickname.toUpperCase()}_`;
    expect((await check(second.playerId, similar)).body).toEqual({ available: false });
    const refused = await claim(second.playerId, similar);
    expect(refused.status).toBe(409);
    expect(codeOf(refused)).toBe('nicknameTaken');
    // The owner may take it again and change the way it is written.
    expect((await claim(first.playerId, first.nickname)).status).toBe(200);
    expect((await claim(first.playerId, first.nickname.toUpperCase())).status).toBe(200);
  });

  it('become free when the player takes another one', async () => {
    const { playerId, nickname } = newPlayer();
    const other = newPlayer();
    await claim(playerId, nickname);
    await claim(playerId, newPlayer().nickname);
    expect((await claim(other.playerId, nickname)).status).toBe(200);
  });

  it('go to exactly one of many players who want them at once', async () => {
    const { nickname } = newPlayer();
    const answers = await Promise.all(
      Array.from({ length: 8 }, () => claim(randomUUID(), nickname)),
    );
    const statuses = answers.map((a) => a.status);
    expect(statuses.filter((s) => s === 200)).toHaveLength(1);
    expect(statuses.filter((s) => s === 409)).toHaveLength(7);
  });

  it('leave nothing behind when one player takes several at once', async () => {
    const { playerId, nickname } = newPlayer();
    await claim(playerId, nickname);
    const wanted = Array.from({ length: 4 }, () => newPlayer().nickname);
    const answers = await Promise.all(wanted.map((name) => claim(playerId, name)));
    expect(answers.every((a) => a.status === 200)).toBe(true);
    const stranger = randomUUID();
    const free = await Promise.all([nickname, ...wanted].map((name) => check(stranger, name)));
    expect(free.filter((a) => !(a.body as { available: boolean }).available)).toHaveLength(1);
  });

  it('work in every language of the game', async () => {
    for (const nickname of ['Шалёны Шар', 'كرة الفراغ']) {
      const { playerId } = newPlayer();
      expect((await claim(playerId, nickname)).status).toBe(200);
      expect((await check(randomUUID(), nickname)).body).toEqual({ available: false });
    }
  });
});

describe('leaderboard', () => {
  it('keeps the best run of a player', async () => {
    const player = newPlayer();
    expect((await submit({ ...player, distance: 700 })).body).toEqual({ best: 700 });
    expect((await submit({ ...player, distance: 300 })).body).toEqual({ best: 700 });
    expect((await submit({ ...player, distance: 900 })).body).toEqual({ best: 900 });
    const { entries, me } = await board(player.playerId);
    expect(me).toMatchObject({ distance: 900, nickname: player.nickname, me: true });
    expect(entries.filter((e) => e.me)).toHaveLength(1);
  });

  it('shows a new nickname on the old record', async () => {
    const player = newPlayer();
    const { nickname } = newPlayer();
    await submit({ ...player, distance: 650 });
    await submit({ ...player, board: 'daily', day: today, distance: 350 });
    await claim(player.playerId, nickname);
    expect((await board(player.playerId)).me).toMatchObject({ nickname, distance: 650 });
    expect((await board(player.playerId, today)).me).toMatchObject({ nickname, distance: 350 });
  });

  it('never tells the ids of the players', async () => {
    const player = newPlayer();
    await submit(player);
    const query = new URLSearchParams({ playerId: randomUUID(), board: 'free' });
    const { body } = await call(`${ROUTES.leaderboard}?${query}`);
    const text = JSON.stringify(body);
    expect(text).toContain(player.nickname);
    expect(text).not.toContain(player.playerId);
  });

  it('refuses a score under the nickname of somebody else', async () => {
    const owner = newPlayer();
    await claim(owner.playerId, owner.nickname);
    const answer = await submit({ playerId: randomUUID(), nickname: owner.nickname });
    expect(answer.status).toBe(409);
  });

  it('refuses an impossible speed', async () => {
    const answer = await submit({ ...newPlayer(), distance: 90_000, time: 60 });
    expect(answer.status).toBe(422);
    expect(codeOf(answer)).toBe('implausibleScore');
  });

  it('has a separate board for every day and closes the old ones', async () => {
    const player = newPlayer();
    const yesterday = dayFromNow(-1);
    const empty = await board(player.playerId, yesterday);
    expect(empty).toEqual({ entries: [], me: null, total: 0 });
    await submit({ ...player, board: 'daily', day: yesterday, distance: 420 });
    expect(await board(player.playerId, yesterday)).toEqual({
      entries: [{ rank: 1, nickname: player.nickname, distance: 420, me: true }],
      me: { rank: 1, nickname: player.nickname, distance: 420, me: true },
      total: 1,
    });
    expect((await board(player.playerId, today)).me).toBeNull();
    for (const day of [dayFromNow(-9), dayFromNow(5)]) {
      expect((await submit({ ...player, board: 'daily', day })).status).toBe(400);
    }
  });

  it('puts equal runs below the shown rows after them', async () => {
    const day = dayFromNow(-2);
    const players = Array.from({ length: LEADERBOARD_SIZE + 4 }, newPlayer);
    for (let i = 0; i < players.length; i += 15) {
      const group = players.slice(i, i + 15);
      await Promise.all(group.map((p) => submit({ ...p, board: 'daily', day, distance: 500 })));
    }
    const { entries } = await board(randomUUID(), day);
    const shown = new Set(entries.map((e) => e.nickname));
    const below = players.filter((p) => !shown.has(p.nickname));
    expect(below).toHaveLength(4);
    for (const { playerId } of below) {
      expect((await board(playerId, day)).me?.rank).toBe(LEADERBOARD_SIZE + 1);
    }
  });

  it('tells the place of a player below the shown rows', async () => {
    const day = dayFromNow(1);
    const players = Array.from({ length: LEADERBOARD_SIZE + 5 }, newPlayer);
    for (let i = 0; i < players.length; i += 15) {
      const group = players.slice(i, i + 15);
      const answers = await Promise.all(
        group.map((p, k) => submit({ ...p, board: 'daily', day, distance: 1000 - (i + k) })),
      );
      expect(answers.every((a) => a.status === 200)).toBe(true);
    }
    const last = players.at(-1)!;
    const { entries, me, total } = await board(last.playerId, day);
    expect(entries).toHaveLength(LEADERBOARD_SIZE);
    expect(entries.map((e) => e.rank)).toEqual(entries.map((_, i) => i + 1));
    expect(entries.some((e) => e.me)).toBe(false);
    expect(me).toMatchObject({ rank: players.length, distance: 1000 - players.length + 1 });
    expect(total).toBe(players.length);
  });
});
