import { TransactionCanceledException } from '@aws-sdk/client-dynamodb';
import { TransactWriteCommand } from '@aws-sdk/lib-dynamodb';
import type { TransactWriteCommandInput } from '@aws-sdk/lib-dynamodb';
import { setTimeout as wait } from 'node:timers/promises';
import { db } from './table';

const ATTEMPTS = 8;
const FIRST_DELAY_MS = 20;

/**
 * Writes everything or nothing. Returns the number of the write whose condition is not met,
 * or null when all is written. Two writes of one item at once are not an error: the later one
 * waits. The AWS SDK does not repeat such transactions itself.
 */
export async function writeTogether(
  TransactItems: NonNullable<TransactWriteCommandInput['TransactItems']>,
): Promise<number | null> {
  for (let attempt = 1; ; attempt++) {
    try {
      await db.send(new TransactWriteCommand({ TransactItems }));
      return null;
    } catch (error) {
      if (!(error instanceof TransactionCanceledException)) throw error;
      const reasons = error.CancellationReasons?.map((r) => r.Code) ?? [];
      const failed = reasons.indexOf('ConditionalCheckFailed');
      if (failed >= 0) return failed;
      if (!reasons.includes('TransactionConflict') || attempt === ATTEMPTS) throw error;
      await wait(FIRST_DELAY_MS * 2 ** Math.min(attempt, 4) * (0.5 + Math.random()));
    }
  }
}
