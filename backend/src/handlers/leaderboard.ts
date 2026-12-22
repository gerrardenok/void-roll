import { leaderboardQuerySchema, leaderboardSchema } from '@void-roll/api-contract';
import { endpoint } from '../lib/http';
import { readLeaderboard } from '../storage/scores';

export const handler = endpoint({
  input: leaderboardQuerySchema,
  from: 'query',
  output: leaderboardSchema,
  run: ({ playerId, day }) => readLeaderboard(day ?? 'free', playerId),
});
