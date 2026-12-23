import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { renderSpec } from '../src/openapi.ts';

writeFileSync(join(import.meta.dirname, '../../../spec/openapi.yaml'), renderSpec());
