import { spawn } from 'node:child_process';
import type { ChildProcess } from 'node:child_process';
import { createRequire } from 'node:module';
import { setTimeout as wait } from 'node:timers/promises';
import type { TestProject } from 'vitest/node';

declare module 'vitest' {
  interface ProvidedContext {
    apiUrl: string;
    apiKey: string;
  }
}

const serverless = createRequire(import.meta.url).resolve('serverless/bin/serverless.js');

/** Other ports than in development, so both can run at once. */
const PORTS = { PORT: '3910', LAMBDA_PORT: '3912', DYNAMODB_PORT: '8910' };
const API_KEY = 'key-of-the-end-to-end-tests';
const START_TIMEOUT_MS = 100_000;

async function isReady(url: string): Promise<boolean> {
  try {
    return (await fetch(`${url}/v1/health`)).ok;
  } catch {
    return false;
  }
}

function stop(server: ChildProcess): void {
  // The database is a child of the server, so the whole group has to go.
  if (server.pid !== undefined && server.exitCode === null) process.kill(-server.pid, 'SIGINT');
}

/** Starts the real functions with serverless-offline and an empty DynamoDB Local. */
export default async function setup(project: TestProject): Promise<() => Promise<void>> {
  const url = `http://127.0.0.1:${PORTS.PORT}`;
  let log = '';
  const server = spawn(process.execPath, [serverless, 'offline', 'start', '--stage', 'local'], {
    env: { ...process.env, ...PORTS, API_KEY, HOST: '127.0.0.1', SLS_TELEMETRY_DISABLED: '1' },
    detached: true,
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  const remember = (chunk: Buffer): void => {
    log += chunk.toString();
  };
  server.stdout.on('data', remember);
  server.stderr.on('data', remember);
  const deadline = Date.now() + START_TIMEOUT_MS;
  while (!(await isReady(url))) {
    if (server.exitCode !== null || Date.now() > deadline) {
      stop(server);
      throw new Error(`The server did not start:\n${log}`);
    }
    await wait(300);
  }
  project.provide('apiUrl', url);
  project.provide('apiKey', API_KEY);
  return async () => {
    stop(server);
    await wait(1000);
  };
}
