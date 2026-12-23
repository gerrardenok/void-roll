import { z } from 'zod';

export const API_KEY_HEADER = 'x-api-key';
export const MAX_NICKNAME_LENGTH = 16;
/** Rows of the leaderboard in one answer. */
export const LEADERBOARD_SIZE = 100;

export const ROUTES = {
  health: '/v1/health',
  nickname: '/v1/nickname',
  scores: '/v1/scores',
  leaderboard: '/v1/leaderboard',
} as const;

/**
 * A nickname belongs to whoever took it first. Letter case and punctuation
 * do not make it different.
 */
export function nicknameKey(nickname: string): string {
  const key = nickname
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]/gu, '');
  return key || nickname.trim();
}

export const healthSchema = z.object({ ok: z.literal(true) }).meta({ id: 'Health' });
export type Health = z.infer<typeof healthSchema>;

export const playerIdSchema = z.uuid().meta({
  description:
    'Known only to the phone of the player and the server, never sent to anybody else. Proves who owns the nickname',
});
export const nicknameSchema = z
  .string()
  .trim()
  .min(1)
  .max(MAX_NICKNAME_LENGTH)
  .regex(/^[^\p{C}<>]+$/u);
export const daySchema = z.iso
  .date()
  .meta({ description: 'Only for the daily board, which needs it. The other board has no day' });
export const boardSchema = z.enum(['free', 'daily']);
export type Board = z.infer<typeof boardSchema>;

export const claimNicknameSchema = z
  .object({
    playerId: playerIdSchema,
    nickname: nicknameSchema,
  })
  .meta({ id: 'ClaimNickname' });
export type ClaimNickname = z.infer<typeof claimNicknameSchema>;

/** GET and POST of the nickname answer the same: is it free for this player. */
export const nicknameStatusSchema = z
  .object({ available: z.boolean() })
  .meta({ id: 'NicknameStatus' });
export type NicknameStatus = z.infer<typeof nicknameStatusSchema>;

const dailyNeedsDay = (value: { board: Board; day?: string }): boolean =>
  (value.board === 'daily') === (value.day !== undefined);
const dayError = { message: 'The daily board needs a day, the other one has none', path: ['day'] };

export const submitScoreSchema = z
  .object({
    playerId: playerIdSchema,
    nickname: nicknameSchema,
    board: boardSchema,
    day: daySchema.optional(),
    // The limit is over an hour of rolling at full speed.
    distance: z.int().min(1).max(200_000).meta({ description: 'Metres' }),
    time: z.number().min(0.01).max(200_000).meta({ description: 'Seconds' }),
  })
  .refine(dailyNeedsDay, dayError)
  .meta({ id: 'SubmitScore' });
export type SubmitScore = z.infer<typeof submitScoreSchema>;

export const submittedScoreSchema = z
  .object({
    best: z.int().meta({ description: 'The best distance of the player after this run, metres' }),
  })
  .meta({ id: 'SubmittedScore' });
export type SubmittedScore = z.infer<typeof submittedScoreSchema>;

export const leaderboardQuerySchema = z
  .object({
    playerId: playerIdSchema,
    board: boardSchema,
    day: daySchema.optional(),
  })
  .refine(dailyNeedsDay, dayError);
export type LeaderboardQuery = z.infer<typeof leaderboardQuerySchema>;

export const leaderboardEntrySchema = z
  .object({
    rank: z.int().min(1),
    nickname: z.string(),
    distance: z.int(),
    me: z.boolean(),
  })
  .meta({ id: 'LeaderboardEntry' });
export type LeaderboardEntry = z.infer<typeof leaderboardEntrySchema>;

export const leaderboardSchema = z
  .object({
    entries: z.array(leaderboardEntrySchema).max(LEADERBOARD_SIZE),
    total: z.int().min(0),
    // Not a reference: OpenAPI 3.0 does not allow one to be null.
    me: z
      .object(leaderboardEntrySchema.shape)
      .nullable()
      .meta({ description: 'The place of the player, also when it is below the shown rows' }),
  })
  .meta({ id: 'Leaderboard' });
export type Leaderboard = z.infer<typeof leaderboardSchema>;

export const errorCodeSchema = z.enum([
  'unauthorized',
  'invalidRequest',
  'nicknameTaken',
  'implausibleScore',
  'internal',
]);
export type ErrorCode = z.infer<typeof errorCodeSchema>;
export const errorSchema = z
  .object({ error: errorCodeSchema, message: z.string() })
  .meta({ id: 'Error' });
export type ApiError = z.infer<typeof errorSchema>;
