import { DynamoDBClient } from '@aws-sdk/client-dynamodb';
import { DynamoDBDocumentClient } from '@aws-sdk/lib-dynamodb';
import { requireEnv } from '../lib/env';

/** Only `serverless offline` has it. The local database takes any credentials. */
const endpoint = process.env.DYNAMODB_ENDPOINT;
const local = endpoint
  ? {
      endpoint,
      region: 'localhost',
      credentials: { accessKeyId: 'local', secretAccessKey: 'local' },
    }
  : {};

export const db = DynamoDBDocumentClient.from(new DynamoDBClient(local), {
  marshallOptions: { removeUndefinedValues: true },
});
export const tableName = (): string => requireEnv('TABLE_NAME');

/**
 * One table for everything:
 *   NICKNAME#<key> / OWNER         who took the nickname
 *   PLAYER#<id>    / PROFILE       the nickname of the player
 *   BOARD#<board>  / PLAYER#<id>   the best run, also in the index byDistance
 *   BOARD#<board>  / TOTAL         how many players the board has
 */
export const keys = {
  nickname: (key: string) => ({ pk: `NICKNAME#${key}`, sk: 'OWNER' }),
  player: (id: string) => ({ pk: `PLAYER#${id}`, sk: 'PROFILE' }),
  score: (board: string, id: string) => ({ pk: `BOARD#${board}`, sk: `PLAYER#${id}` }),
  total: (board: string) => ({ pk: `BOARD#${board}`, sk: 'TOTAL' }),
};
