import { describe, expect, it } from 'vitest';
import { leaderboardQuerySchema, nicknameKey, nicknameSchema, submitScoreSchema } from '../src';

describe('nickname', () => {
  it('is the same whatever the case, the width and the punctuation', () => {
    for (const same of ['Roller', ' roller ', 'R.O_L-L E R', 'ＲＯＬＬＥＲ']) {
      expect(nicknameKey(same)).toBe('roller');
    }
    expect(nicknameKey('Шалёны Шар')).toBe('шалёнышар');
    expect(nicknameKey('كرة الفراغ')).toBe('كرةالفراغ');
  });

  it('made of signs only still has a key', () => {
    expect(nicknameKey(' ★★ ')).toBe('★★');
    expect(nicknameKey('★')).not.toBe(nicknameKey('☆'));
  });

  it('is trimmed and limited', () => {
    expect(nicknameSchema.parse('  Roller  ')).toBe('Roller');
    for (const wrong of ['', '   ', 'a'.repeat(17), '<b>', 'a\u0000b', 'a\u202Eb', 'a\nb']) {
      expect(nicknameSchema.safeParse(wrong).success, JSON.stringify(wrong)).toBe(false);
    }
  });
});

describe('score', () => {
  const score = {
    playerId: '3f2b8c1e-5d47-4a90-8e6b-1c2d3e4f5a6b',
    nickname: 'Roller',
    board: 'free',
    distance: 9,
    time: 1,
  };
  const accepts = (change: object): boolean =>
    submitScoreSchema.safeParse({ ...score, ...change }).success;

  it('has a day only on the daily board', () => {
    expect(accepts({})).toBe(true);
    expect(accepts({ board: 'daily', day: '2026-02-28' })).toBe(true);
    expect(accepts({ board: 'daily' })).toBe(false);
    expect(accepts({ day: '2026-02-28' })).toBe(false);
    expect(accepts({ board: 'daily', day: '2026-02-30' })).toBe(false);
  });

  it('is a whole positive distance in a positive time', () => {
    for (const distance of [0, -1, 1.5, NaN, Infinity, 200_001, '9']) {
      expect(accepts({ distance }), String(distance)).toBe(false);
    }
    for (const time of [0, -1, NaN, Infinity]) expect(accepts({ time }), String(time)).toBe(false);
  });

  it('is read by the same rule', () => {
    const query = { playerId: score.playerId, board: 'daily' };
    expect(leaderboardQuerySchema.safeParse(query).success).toBe(false);
    expect(leaderboardQuerySchema.safeParse({ ...query, day: '2026-01-01' }).success).toBe(true);
  });
});
