import { ConditionalCheckFailedException } from '@aws-sdk/client-dynamodb';
import { GetCommand, QueryCommand, UpdateCommand } from '@aws-sdk/lib-dynamodb';
import type { QueryCommandInput } from '@aws-sdk/lib-dynamodb';
import { LEADERBOARD_SIZE } from '@void-roll/api-contract';
import type { Leaderboard, LeaderboardEntry } from '@void-roll/api-contract';
import { db, keys, tableName } from './table';
import { writeTogether } from './transaction';

export interface Score {
  /** `free`, or the day of a daily track. */
  board: string;
  playerId: string;
  nickname: string;
  distance: number;
  time: number;
  expiresAt?: number;
}

interface ScoreItem {
  sk: string;
  nickname: string;
  distance: number;
}

async function findScore(board: string, playerId: string): Promise<ScoreItem | undefined> {
  const { Item } = await db.send(
    new GetCommand({
      TableName: tableName(),
      Key: keys.score(board, playerId),
      ConsistentRead: true,
    }),
  );
  return Item as ScoreItem | undefined;
}

/** The first run of a player on a board also makes the board one player larger. */
async function addScore(score: Score): Promise<boolean> {
  const TableName = tableName();
  const { board, playerId, expiresAt } = score;
  const failed = await writeTogether([
    {
      Put: {
        TableName,
        Item: { ...keys.score(board, playerId), ...withoutPlayer(score) },
        ConditionExpression: 'attribute_not_exists(pk)',
      },
    },
    {
      Update: {
        TableName,
        Key: keys.total(board),
        UpdateExpression: `ADD players :one${expiresAt === undefined ? '' : ' SET expiresAt = :expiresAt'}`,
        ExpressionAttributeValues: { ':one': 1, ':expiresAt': expiresAt },
      },
    },
  ]);
  return failed === null;
}

const withoutPlayer = ({ playerId: _, ...item }: Score): Omit<Score, 'playerId'> => item;

async function improveScore({ board, playerId, nickname, distance, time }: Score): Promise<void> {
  try {
    await db.send(
      new UpdateCommand({
        TableName: tableName(),
        Key: keys.score(board, playerId),
        UpdateExpression: 'SET distance = :distance, #time = :time, nickname = :nickname',
        ConditionExpression: 'distance < :distance',
        ExpressionAttributeNames: { '#time': 'time' },
        ExpressionAttributeValues: { ':distance': distance, ':time': time, ':nickname': nickname },
      }),
    );
  } catch (error) {
    // A better run is already there.
    if (!(error instanceof ConditionalCheckFailedException)) throw error;
  }
}

/** Keeps only the best run and returns its distance. */
export async function saveScore(score: Score): Promise<number> {
  const old = await findScore(score.board, score.playerId);
  if (old && old.distance >= score.distance) return old.distance;
  if (old || !(await addScore(score))) await improveScore(score);
  const saved = await findScore(score.board, score.playerId);
  return saved?.distance ?? score.distance;
}

const byDistance = (board: string): QueryCommandInput => ({
  TableName: tableName(),
  IndexName: 'byDistance',
  KeyConditionExpression: 'board = :board',
  ExpressionAttributeValues: { ':board': board },
});

async function topScores(board: string): Promise<ScoreItem[]> {
  const { Items } = await db.send(
    new QueryCommand({
      ...byDistance(board),
      ScanIndexForward: false,
      Limit: LEADERBOARD_SIZE,
    }),
  );
  return (Items ?? []) as ScoreItem[];
}

/** A page has about eight thousand players. Beyond the last one the exact place does not matter. */
const MAX_COUNT_PAGES = 4;

/** Reads every better run, so without a limit one request could cost as much as thousands. */
async function countBetter(board: string, distance: number): Promise<number> {
  let count = 0;
  let next: QueryCommandInput['ExclusiveStartKey'];
  for (let i = 0; i < MAX_COUNT_PAGES; i++) {
    const page = await db.send(
      new QueryCommand({
        ...byDistance(board),
        KeyConditionExpression: 'board = :board AND distance > :distance',
        ExpressionAttributeValues: { ':board': board, ':distance': distance },
        Select: 'COUNT',
        ExclusiveStartKey: next,
      }),
    );
    count += page.Count ?? 0;
    next = page.LastEvaluatedKey;
    if (!next) break;
  }
  return count;
}

async function countPlayers(board: string): Promise<number> {
  const { Item } = await db.send(
    new GetCommand({ TableName: tableName(), Key: keys.total(board) }),
  );
  return (Item?.players as number | undefined) ?? 0;
}

/** Other players are shown by their nicknames only: a player id works like a password. */
export async function readLeaderboard(board: string, playerId: string): Promise<Leaderboard> {
  const [top, mine, players] = await Promise.all([
    topScores(board),
    findScore(board, playerId),
    countPlayers(board),
  ]);
  const mySortKey = keys.score(board, playerId).sk;
  const entries = top.map(({ sk, nickname, distance }, i): LeaderboardEntry => {
    return { rank: i + 1, nickname, distance, me: sk === mySortKey };
  });
  let me = entries.find((e) => e.me) ?? null;
  if (!me && mine) {
    // Players with the same distance are not counted, but the shown ones are above anyway.
    const rank = Math.max(await countBetter(board, mine.distance), entries.length) + 1;
    me = { rank, nickname: mine.nickname, distance: mine.distance, me: true };
  }
  return { entries, me, total: Math.max(players, entries.length) };
}
