import { TransactionCanceledException } from '@aws-sdk/client-dynamodb';
import { beforeEach, expect, it, vi } from 'vitest';
import { writeTogether } from '../src/storage/transaction';

const send = vi.hoisted(() => vi.fn());
vi.mock('../src/storage/table', () => ({ db: { send } }));
vi.mock('node:timers/promises', () => ({ setTimeout: () => Promise.resolve() }));

const cancelled = (...codes: string[]) =>
  new TransactionCanceledException({
    message: 'cancelled',
    $metadata: {},
    CancellationReasons: codes.map((Code) => ({ Code })),
  });

beforeEach(() => {
  send.mockReset();
});

it('says which condition is not met', async () => {
  send.mockResolvedValueOnce({});
  expect(await writeTogether([])).toBeNull();
  send.mockRejectedValueOnce(cancelled('None', 'ConditionalCheckFailed'));
  expect(await writeTogether([])).toBe(1);
});

it('waits for another write of the same item', async () => {
  send.mockRejectedValueOnce(cancelled('TransactionConflict')).mockResolvedValueOnce({});
  expect(await writeTogether([])).toBeNull();
  expect(send).toHaveBeenCalledTimes(2);
});

it('gives up after some attempts', async () => {
  send.mockRejectedValue(cancelled('TransactionConflict'));
  await expect(writeTogether([])).rejects.toThrow('cancelled');
  expect(send).toHaveBeenCalledTimes(8);
});

it('never hides or repeats other errors', async () => {
  send.mockRejectedValue(new Error('no network'));
  await expect(writeTogether([])).rejects.toThrow('no network');
  expect(send).toHaveBeenCalledTimes(1);
});
