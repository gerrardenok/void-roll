// Downloads DynamoDB Local once. It needs Java 17 or newer.
import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
if (!existsSync(join(root, '.dynamodb/DynamoDBLocal.jar'))) {
  const serverless = createRequire(import.meta.url).resolve('serverless/bin/serverless.js');
  execFileSync(process.execPath, [serverless, 'dynamodb', 'install', '--stage', 'local'], {
    cwd: root,
    stdio: 'inherit',
    env: { API_KEY: 'not-needed-here', ...process.env },
  });
}
