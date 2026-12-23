import { join } from 'node:path';
import { OpenAPIBackend } from 'openapi-backend';
import { expect } from 'vitest';

const spec = new OpenAPIBackend({
  definition: join(import.meta.dirname, '../../spec/openapi.yaml'),
  strict: true,
});
await spec.init();

/** Compares real traffic with spec/openapi.yaml, independently of the schemas in the code. */
export function expectSpec(
  path: string,
  { method = 'GET', body }: RequestInit,
  answer: { status: number; body: unknown },
): void {
  const [route = '', query = ''] = path.split('?');
  const request = {
    method,
    path: route,
    query,
    headers: { 'content-type': 'application/json' },
    body: body as string | undefined,
  };
  const operation = spec.matchOperation(request);
  const place = `${method} ${route} ${answer.status}`;
  if (!operation) throw new Error(`${place}: not in the specification`);
  expect(Object.keys(operation.responses ?? {}), place).toContain(String(answer.status));
  expect(spec.validateResponse(answer.body, operation, answer.status).errors, place).toBeFalsy();
  // What the server takes has to be allowed by the specification.
  if (answer.status === 200) {
    expect(spec.validateRequest(request, operation).errors, place).toBeFalsy();
  }
}
