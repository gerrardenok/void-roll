import { ConditionalCheckFailedException } from '@aws-sdk/client-dynamodb';
import { GetCommand, UpdateCommand } from '@aws-sdk/lib-dynamodb';
import type { TransactWriteCommandInput } from '@aws-sdk/lib-dynamodb';
import { nicknameKey } from '@void-roll/api-contract';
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

/** Takes the nickname and lets the old one go. Returns false when somebody has it. */
export async function claimNickname(playerId: string, nickname: string): Promise<boolean> {
  const profile = await read<Profile>(keys.player(playerId));
  if (profile?.nickname === nickname) return true;
  const TableName = tableName();
  const key = nicknameKey(nickname);
  const mine = { ExpressionAttributeValues: { ':me': playerId } };
  const writes: NonNullable<TransactWriteCommandInput['TransactItems']> = [
    {
      Put: {
        TableName,
        Item: { ...keys.nickname(key), playerId, nickname },
        ConditionExpression: 'attribute_not_exists(pk) OR playerId = :me',
        ...mine,
      },
    },
    { Put: { TableName, Item: { ...keys.player(playerId), nickname } } },
  ];
  const oldKey = profile && nicknameKey(profile.nickname);
  if (oldKey && oldKey !== key) {
    writes.push({
      Delete: {
        TableName,
        Key: keys.nickname(oldKey),
        ConditionExpression: 'attribute_not_exists(pk) OR playerId = :me',
        ...mine,
      },
    });
  }
  if (!(await writeTogether(writes))) return false;
  if (profile) await renameScore('free', playerId, nickname);
  return true;
}

async function renameScore(board: string, playerId: string, nickname: string): Promise<void> {
  try {
    await db.send(
      new UpdateCommand({
        TableName: tableName(),
        Key: keys.score(board, playerId),
        UpdateExpression: 'SET nickname = :nickname',
        ConditionExpression: 'attribute_exists(pk)',
        ExpressionAttributeValues: { ':nickname': nickname },
      }),
    );
  } catch (error) {
    // The player has no record yet.
    if (!(error instanceof ConditionalCheckFailedException)) throw error;
  }
}
