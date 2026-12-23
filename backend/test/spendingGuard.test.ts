import type { SNSEvent } from 'aws-lambda';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { handler } from '../src/handlers/spendingGuard';

const { send } = vi.hoisted(() => ({
  send: vi.fn<(command: { input: object }) => Promise<object>>(() => Promise.resolve({})),
}));
vi.mock('@aws-sdk/client-apigatewayv2', async (original) => ({
  ...(await original<object>()),
  ApiGatewayV2Client: class {
    send = send;
  },
}));
vi.mock('@aws-sdk/client-sns', async (original) => ({
  ...(await original<object>()),
  SNSClient: class {
    send = send;
  },
}));

beforeEach(() => {
  send.mockClear();
  vi.stubEnv('API_ID', 'api');
  vi.stubEnv('ALERTS_TOPIC', 'topic');
  vi.stubEnv('RATE_LIMIT', '10');
  vi.stubEnv('BURST_LIMIT', '20');
});
afterEach(() => {
  vi.unstubAllEnvs();
});
const sent = () => send.mock.calls.map(([command]) => command.input);

it('closes the API when the budget or the daily limit is reached, and tells why', async () => {
  await handler({ Records: [{ Sns: { Subject: 'AWS Budgets: 90%' } }] } as SNSEvent);
  expect(sent()).toEqual([
    {
      ApiId: 'api',
      StageName: '$default',
      DefaultRouteSettings: { ThrottlingRateLimit: 0, ThrottlingBurstLimit: 0 },
    },
    expect.objectContaining({ Message: expect.stringContaining('AWS Budgets: 90%') }),
  ]);
});

it('opens it by hand with the usual limits', async () => {
  await handler({ open: true });
  expect(sent()[0]).toMatchObject({
    DefaultRouteSettings: { ThrottlingRateLimit: 10, ThrottlingBurstLimit: 20 },
  });
});

it('fails loudly when the API stays open', async () => {
  send.mockRejectedValueOnce(new Error('not allowed'));
  await expect(handler({ Records: [] } as unknown as SNSEvent)).rejects.toThrow('not allowed');
  expect(send).toHaveBeenCalledTimes(1);
});
