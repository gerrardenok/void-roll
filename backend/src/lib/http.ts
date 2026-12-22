import { createHash, timingSafeEqual } from 'node:crypto';
import { API_KEY_HEADER } from '@void-roll/api-contract';
import type { ApiError, ErrorCode } from '@void-roll/api-contract';
import type { APIGatewayProxyEventV2, APIGatewayProxyStructuredResultV2 } from 'aws-lambda';
import type { z } from 'zod';
import { requireEnv } from './env';

type Response = APIGatewayProxyStructuredResultV2;
export type Handler = (event: APIGatewayProxyEventV2) => Promise<Response>;

const STATUS: Record<ErrorCode, number> = {
  invalidRequest: 400,
  unauthorized: 401,
  notFound: 404,
  nicknameTaken: 409,
  implausibleScore: 422,
  internal: 500,
};

/** An answer the app understands. Everything else becomes `internal`. */
export class HttpError extends Error {
  constructor(
    readonly code: ErrorCode,
    message: string,
  ) {
    super(message);
  }
}

const respond = (statusCode: number, body: object): Response => ({
  statusCode,
  headers: { 'content-type': 'application/json', 'cache-control': 'no-store' },
  body: JSON.stringify(body),
});

const digest = (value: string): Buffer => createHash('sha256').update(value).digest();

/** Hashes have one length, so the time of the comparison tells nothing about the key. */
function isKeyValid(event: APIGatewayProxyEventV2): boolean {
  const key = event.headers[API_KEY_HEADER] ?? '';
  return timingSafeEqual(digest(key), digest(requireEnv('API_KEY')));
}

function failure(error: unknown): Response {
  if (!(error instanceof HttpError)) {
    console.error(error);
    return respond(500, { error: 'internal', message: 'Something broke' } satisfies ApiError);
  }
  const body: ApiError = { error: error.code, message: error.message };
  return respond(STATUS[error.code], body);
}

interface Endpoint<Input, Output> {
  input: z.ZodType<Input>;
  /** Where the input comes from. */
  from: 'query' | 'body';
  output: z.ZodType<Output>;
  run: (input: Input) => Promise<Output>;
}

function readInput(event: APIGatewayProxyEventV2, from: 'query' | 'body'): unknown {
  if (from === 'query') return event.queryStringParameters ?? {};
  const text = event.isBase64Encoded
    ? Buffer.from(event.body ?? '', 'base64').toString('utf8')
    : (event.body ?? '');
  try {
    return JSON.parse(text);
  } catch {
    throw new HttpError('invalidRequest', 'The body is not JSON');
  }
}

/** Checks the key and the input, and answers only with what the contract allows. */
export function endpoint<Input, Output extends object>({
  input,
  from,
  output,
  run,
}: Endpoint<Input, Output>): Handler {
  return async (event) => {
    try {
      if (!isKeyValid(event)) throw new HttpError('unauthorized', 'The API key is wrong');
      const parsed = input.safeParse(readInput(event, from));
      if (!parsed.success) {
        const issue = parsed.error.issues[0];
        const place = issue?.path.join('.') ?? '';
        throw new HttpError('invalidRequest', `${place}: ${issue?.message ?? 'wrong input'}`);
      }
      return respond(200, output.parse(await run(parsed.data)));
    } catch (error) {
      return failure(error);
    }
  };
}
