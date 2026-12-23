import type { Health } from '@void-roll/api-contract';
import type { Handler } from '../lib/http';

/** Open to everybody: shows only that the server is alive. */
export const handler: Handler = async () => ({
  statusCode: 200,
  headers: { 'content-type': 'application/json' },
  body: JSON.stringify({ ok: true } satisfies Health),
});
