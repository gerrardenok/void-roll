import { GetCommand } from '@aws-sdk/lib-dynamodb';
import type { TransactWriteCommandInput } from '@aws-sdk/lib-dynamodb';
import { nicknameKey } from '@void-roll/api-contract';
import { openDays } from '../lib/rules';
import { db, keys, tableName } from './table';
import { writeTogether } from './transaction';

interface Owner {
  playerId: string;
}
interface Profile {
  nickname: string;
}

async function read<T>(key: { pk: string; sk: string }): Promise<T | undefined> {
  const { Item } = await db.send(
    new GetCommand({ TableName: tableName(), Key: key, ConsistentRead: true }),
  );
  return Item as T | undefined;
}

export async function isNicknameFree(playerId: string, nickname: string): Promise<boolean> {
  const owner = await read<Owner>(keys.nickname(nicknameKey(nickname)));
  return !owner || owner.playerId === playerId;
}

type Writes = NonNullable<TransactWriteCommandInput['TransactItems']>;
/** Position of the write that fails when the nickname belongs to somebody else. */
const NICKNAME_WRITE = 0;
/** Each lost attempt means that another request of the same player has won. */
const RENAME_ATTEMPTS = 5;

/** Takes the nickname and lets the old one go. Returns false when somebody has it. */
export async function claimNickname(playerId: string, nickname: string): Promise<boolean> {
  for (let attempt = 1; attempt <= RENAME_ATTEMPTS; attempt++) {
    const profile = await read<Profile>(keys.player(playerId));
    if (profile?.nickname === nickname) return true;
    const failed = await writeTogether(await claimWrites(playerId, nickname, profile));
    if (failed === null) return true;
    if (failed === NICKNAME_WRITE) return false;
    // The same player took another nickname at the same moment, so the old one is to be read again.
  }
  throw new Error('The nickname of the player changes too often');
}

async function claimWrites(playerId: string, nickname: string, old?: Profile): Promise<Writes> {
  const TableName = tableName();
  const key = nicknameKey(nickname);
  const mine = {
    ConditionExpression: 'attribute_not_exists(pk) OR playerId = :me',
    ExpressionAttributeValues: { ':me': playerId },
  };
  const writes: Writes = [
    { Put: { TableName, Item: { ...keys.nickname(key), playerId, nickname }, ...mine } },
    {
      Put: {
        TableName,
        Item: { ...keys.player(playerId), nickname },
        ...(old
          ? {
              ConditionExpression: 'nickname = :old',
              ExpressionAttributeValues: { ':old': old.nickname },
            }
          : { ConditionExpression: 'attribute_not_exists(pk)' }),
      },
    },
  ];
  if (!old) return writes;
  const oldKey = nicknameKey(old.nickname);
  if (oldKey !== key) {
    writes.push({ Delete: { TableName, Key: keys.nickname(oldKey), ...mine } });
  }
  // The boards show the nickname from the time of the run, so it is changed there as well.
  for (const board of await boardsOf(playerId)) {
    writes.push({
      Update: {
        TableName,
        Key: keys.score(board, playerId),
        UpdateExpression: 'SET nickname = :nickname',
        ConditionExpression: 'attribute_exists(pk)',
        ExpressionAttributeValues: { ':nickname': nickname },
      },
    });
  }
  return writes;
}

/** The boards that still take runs and already have one of the player. */
async function boardsOf(playerId: string): Promise<string[]> {
  const boards = ['free', ...openDays(Date.now())];
  const scores = await Promise.all(boards.map((board) => read(keys.score(board, playerId))));
  return boards.filter((_, i) => scores[i] !== undefined);
}
