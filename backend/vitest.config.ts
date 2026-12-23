import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['test/**/*.e2e.ts'],
    globalSetup: 'test/server.ts',
    // Some tests fill a whole board, which takes long on a small CI machine.
    testTimeout: 60_000,
    hookTimeout: 120_000,
  },
});
