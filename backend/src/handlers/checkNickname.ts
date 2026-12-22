import { claimNicknameSchema, nicknameStatusSchema } from '@void-roll/api-contract';
import { endpoint } from '../lib/http';
import { isNicknameFree } from '../storage/nicknames';

export const handler = endpoint({
  input: claimNicknameSchema,
  from: 'query',
  output: nicknameStatusSchema,
  run: async ({ playerId, nickname }) => ({
    available: await isNicknameFree(playerId, nickname),
  }),
});
