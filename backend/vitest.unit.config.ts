import { defineConfig } from 'vitest/config';

/** Without a server and a database. Everything else is checked end to end. */
export default defineConfig({ test: { include: ['test/**/*.test.ts'] } });
