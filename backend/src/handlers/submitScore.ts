import { submitScoreSchema, submittedScoreSchema } from '@void-roll/api-contract';
import { endpoint, HttpError } from '../lib/http';
import { expiryOf, isDayOpen, isPlausible } from '../lib/rules';
import { claimNickname } from '../storage/nicknames';
import { saveScore } from '../storage/scores';

export const handler = endpoint({
  input: submitScoreSchema,
  from: 'body',
  output: submittedScoreSchema,
  run: async (score) => {
    const { playerId, nickname, day, distance, time } = score;
    if (!isPlausible(score)) throw new HttpError('implausibleScore', 'Nobody rolls that fast');
    if (day !== undefined && !isDayOpen(day, Date.now())) {
      throw new HttpError('invalidRequest', 'The board of this day is closed');
    }
    // Also proves that the nickname belongs to the player.
    if (!(await claimNickname(playerId, nickname))) {
      throw new HttpError('nicknameTaken', 'Somebody has this nickname');
    }
    const board = day ?? 'free';
    const expiresAt = day === undefined ? undefined : expiryOf(day);
    return { best: await saveScore({ board, playerId, nickname, distance, time, expiresAt }) };
  },
});
