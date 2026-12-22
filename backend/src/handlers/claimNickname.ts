import { claimNicknameSchema, nicknameStatusSchema } from '@void-roll/api-contract';
import { endpoint, HttpError } from '../lib/http';
import { claimNickname } from '../storage/nicknames';

export const handler = endpoint({
  input: claimNicknameSchema,
  from: 'body',
  output: nicknameStatusSchema,
  run: async ({ playerId, nickname }) => {
    if (await claimNickname(playerId, nickname)) return { available: true };
    throw new HttpError('nicknameTaken', 'Somebody has this nickname');
  },
});
