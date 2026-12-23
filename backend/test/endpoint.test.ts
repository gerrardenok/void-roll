import { API_KEY_HEADER } from '@void-roll/api-contract';
import type { APIGatewayProxyEventV2 } from 'aws-lambda';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { z } from 'zod';
import { endpoint } from '../src/lib/http';

const schema = z.object({ size: z.number() });
const run = vi.fn();
const handler = endpoint({ input: schema, from: 'body', output: schema, run });
const call = (body: string, more: Partial<APIGatewayProxyEventV2> = {}) =>
  handler({ headers: { [API_KEY_HEADER]: 'key' }, body, ...more } as APIGatewayProxyEventV2);

beforeEach(() => vi.stubEnv('API_KEY', 'key'));
afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
  run.mockReset();
});

it('reads a body in base64', async () => {
  run.mockImplementation((input: unknown) => Promise.resolve(input));
  const body = Buffer.from('{"size":3}').toString('base64');
  expect(await call(body, { isBase64Encoded: true })).toMatchObject({
    statusCode: 200,
    body: '{"size":3}',
  });
});

it('sends nothing that is not in the contract', async () => {
  run.mockResolvedValue({ size: 1, playerId: 'secret' });
  expect((await call('{"size":1}')).body).toBe('{"size":1}');
});

it('hides the reason of its own failure from the client, but logs it', async () => {
  const log = vi.spyOn(console, 'error').mockReturnValue();
  run.mockRejectedValue(new Error('table void-roll-prod is missing'));
  const answer = await call('{"size":1}');
  expect(answer.statusCode).toBe(500);
  expect(answer.body).not.toContain('void-roll-prod');
  expect(log).toHaveBeenCalledOnce();
});

it('lets nobody in when the server has no key', async () => {
  vi.stubEnv('API_KEY', '');
  vi.spyOn(console, 'error').mockReturnValue();
  expect((await call('{"size":1}', { headers: {} })).statusCode).toBe(500);
  expect(run).not.toHaveBeenCalled();
});
