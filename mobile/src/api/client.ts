import {
  API_KEY_HEADER,
  errorSchema,
  leaderboardSchema,
  nicknameStatusSchema,
  ROUTES,
  submittedScoreSchema,
} from '@void-roll/api-contract';
import type {
  ClaimNickname,
  ErrorCode,
  Leaderboard,
  LeaderboardQuery,
  NicknameStatus,
  SubmitScore,
  SubmittedScore,
} from '@void-roll/api-contract';
import type { z } from 'zod';
import { API } from '../config/app';

const TIMEOUT_MS = 8000;
const TEMPORARY = new Set([401, 403, 404, 408, 429]);

/**
 * `offline` is everything that may work later: no network, no server, an unreadable answer,
 * or a key and address that an update of the app will replace.
 */
export class ApiFailure extends Error {
  constructor(readonly code: ErrorCode | 'offline') {
    super(code);
  }
}

export const hasServer = API.url !== '';

async function request<T>(
  schema: z.ZodType<T>,
  path: string,
  { method = 'GET', body }: { method?: 'GET' | 'POST'; body?: object } = {},
): Promise<T> {
  if (!hasServer) throw new ApiFailure('offline');
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  let status: number;
  let json: unknown;
  try {
    const response = await fetch(API.url + path, {
      method,
      signal: controller.signal,
      headers: {
        [API_KEY_HEADER]: API.key,
        ...(body && { 'content-type': 'application/json' }),
      },
      ...(body && { body: JSON.stringify(body) }),
    });
    status = response.status;
    json = await response.json();
  } catch {
    throw new ApiFailure('offline');
  } finally {
    clearTimeout(timer);
  }
  if (status >= 400) {
    const error = errorSchema.safeParse(json);
    const temporary = status >= 500 || TEMPORARY.has(status) || !error.success;
    throw new ApiFailure(temporary ? 'offline' : error.data.error);
  }
  const parsed = schema.safeParse(json);
  if (!parsed.success) throw new ApiFailure('offline');
  return parsed.data;
}

const queryOf = (values: Record<string, string | undefined>): string =>
  Object.entries(values)
    .filter((entry): entry is [string, string] => entry[1] !== undefined)
    .map(([key, value]) => `${key}=${encodeURIComponent(value)}`)
    .join('&');

export const api = {
  checkNickname: (query: ClaimNickname): Promise<NicknameStatus> =>
    request(nicknameStatusSchema, `${ROUTES.nickname}?${queryOf(query)}`),
  claimNickname: (body: ClaimNickname): Promise<NicknameStatus> =>
    request(nicknameStatusSchema, ROUTES.nickname, { method: 'POST', body }),
  submitScore: (body: SubmitScore): Promise<SubmittedScore> =>
    request(submittedScoreSchema, ROUTES.scores, { method: 'POST', body }),
  leaderboard: (query: LeaderboardQuery): Promise<Leaderboard> =>
    request(leaderboardSchema, `${ROUTES.leaderboard}?${queryOf(query)}`),
};
