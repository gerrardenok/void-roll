import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { parse } from 'yaml';

const read = (file: string): string => readFileSync(join(import.meta.dirname, file), 'utf8');

it('serverless.yml has exactly the endpoints of the specification', () => {
  const { paths } = parse(read('../../spec/openapi.yaml')) as { paths: Record<string, object> };
  const described = Object.entries(paths).flatMap(([path, methods]) =>
    Object.keys(methods).map((method) => `${method.toUpperCase()} ${path}`),
  );
  const deployed = Array.from(
    read('../serverless.yml').matchAll(/httpApi: ((?:GET|POST|PUT|PATCH|DELETE) \S+)/g),
    ([, route]) => route!,
  );
  expect(new Set(deployed)).toEqual(new Set(described));
});
