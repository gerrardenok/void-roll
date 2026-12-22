import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['test/**/*.e2e.ts'],
    globalSetup: 'test/server.ts',
    testTimeout: 15_000,
    hookTimeout: 120_000,
  },
});
