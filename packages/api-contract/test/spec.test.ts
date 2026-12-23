import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { renderSpec } from '../src/openapi.ts';

it('spec/openapi.yaml is up to date, otherwise run: npm run spec', () => {
  const file = readFileSync(join(import.meta.dirname, '../../../spec/openapi.yaml'), 'utf8');
  expect(file).toBe(renderSpec());
});
