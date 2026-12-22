import { TransactionCanceledException } from '@aws-sdk/client-dynamodb';
import { TransactWriteCommand } from '@aws-sdk/lib-dynamodb';
import type { TransactWriteCommandInput } from '@aws-sdk/lib-dynamodb';
import { setTimeout as wait } from 'node:timers/promises';
import { db } from './table';

const ATTEMPTS = 8;
const FIRST_DELAY_MS = 20;

/**
 * Writes everything or nothing. Returns false when the condition of the first write
 * is not met. Two writes of one item at once are not an error: the later one waits.
 */
export async function writeTogether(
  TransactItems: NonNullable<TransactWriteCommandInput['TransactItems']>,
): Promise<boolean> {
  for (let attempt = 1; ; attempt++) {
    try {
      await db.send(new TransactWriteCommand({ TransactItems }));
      return true;
    } catch (error) {
      if (!(error instanceof TransactionCanceledException)) throw error;
      const reasons = error.CancellationReasons?.map((r) => r.Code) ?? [];
      if (reasons[0] === 'ConditionalCheckFailed') return false;
      if (!reasons.includes('TransactionConflict') || attempt === ATTEMPTS) throw error;
      await wait(FIRST_DELAY_MS * 2 ** Math.min(attempt, 4) * (0.5 + Math.random()));
    }
  }
}
